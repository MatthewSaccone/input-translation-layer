"""Private JSON-lines IPC worker for the trusted desktop process. No HTTP listener."""
import json
import re
import sys
import sqlite3
import tempfile
from pathlib import Path
from datetime import datetime, timezone
from core.execution.hpc import Profile, SlurmDiagnostic
from core.execution.ssh import SSHSession


def parse_status(raw):
    # squeue is authoritative while a job is live; sacct can lag behind.
    lines = [line.split('|', 2) for line in raw.splitlines() if line.strip()]
    for fields in lines:
        if len(fields) == 3 and not re.fullmatch(r'\d+:\d+', fields[2]):
            return {'state': fields[1].split()[0], 'detail': fields[2]}
    if lines and len(lines[-1]) == 3:
        return {'state': lines[-1][1].split()[0], 'detail': 'Exit code: ' + lines[-1][2]}
    return {'state': 'UNKNOWN', 'detail': 'Scheduler record not available'}


class Jobs:
    def __init__(self, path, owner):
        self.db = sqlite3.connect(path)
        self.owner = owner
        self.db.execute('CREATE TABLE IF NOT EXISTS diagnostic_jobs (owner TEXT, job TEXT, submitted TEXT, state TEXT, detail TEXT, PRIMARY KEY(owner,job))')
        self.db.commit()

    def add(self, job):
        self.db.execute('INSERT INTO diagnostic_jobs VALUES (?,?,?,?,?)', (self.owner, job, datetime.now(timezone.utc).isoformat(), 'PENDING', 'Submitted'))
        self.db.commit()

    def list(self):
        rows = self.db.execute('SELECT job,submitted,state,detail FROM diagnostic_jobs WHERE owner=? ORDER BY submitted DESC', (self.owner,))
        return [dict(zip(('job','submitted','state','detail'), row)) for row in rows]

    def require(self, job):
        SlurmDiagnostic.job_id(job)
        if not self.db.execute('SELECT 1 FROM diagnostic_jobs WHERE owner=? AND job=?', (self.owner, job)).fetchone():
            raise ValueError('Job is not registered to this connection profile')

    def update(self, job, status):
        self.require(job)
        self.db.execute('UPDATE diagnostic_jobs SET state=?,detail=? WHERE owner=? AND job=?', (status['state'],status['detail'],self.owner,job))
        self.db.commit()


def emit(**message):
    print(json.dumps(message), flush=True)


def read():
    line = sys.stdin.readline()
    if not line:
        raise EOFError()
    return json.loads(line)


def prompt(title, instructions, questions):
    if not questions:
        return []
    emit(event='prompt', title=title, instructions=instructions, questions=[{'text': q, 'echo': bool(e)} for q,e in questions])
    reply = read()
    answers = reply.get('answers')
    if reply.get('op') != 'answer' or not isinstance(answers,list) or len(answers)!=len(questions) or any(not isinstance(a,str) or len(a)>4096 for a in answers):
        raise RuntimeError('Authentication cancelled or invalid response')
    return answers


def serve():
    ssh = None
    jobs = None
    try:
        initial = read()
        profile = Profile(initial['username'], initial['account'])
        owner = json.dumps([initial['id'],profile.host,profile.username,profile.account])
        jobs = Jobs(initial['database'],owner)
        ssh = SSHSession(profile,Path.home()/'.ssh'/'known_hosts',initial['keyPath'],prompt_handler=prompt)
        identity = ssh.run('hostname; whoami').strip()
        if identity.splitlines()[-1] != profile.username:
            raise RuntimeError('Remote identity does not match the selected profile')
        slurm = SlurmDiagnostic(ssh,profile)
        emit(event='connected',identity=identity,jobs=jobs.list())
        while True:
            request = read()
            op = request.get('op')
            if op == 'disconnect': break
            if not ssh.transport.is_active() or not ssh.transport.is_authenticated():
                raise RuntimeError('SSH disconnected; reconnect to continue')
            try:
                if op == 'submit':
                    job = slurm.submit()
                    jobs.add(job)
                    value = jobs.list()
                elif op == 'list':
                    ssh.run('true')
                    value = jobs.list()
                elif op in ('status','cancel','download'):
                    job = request['job']; jobs.require(job)
                    if op == 'cancel':
                        slurm.cancel(job)
                        jobs.update(job,{'state':'CANCELLING','detail':'Cancellation requested'})
                    else:
                        status = parse_status(slurm.status(job)); jobs.update(job,status)
                        if op == 'download':
                            if status['state'] not in {'COMPLETED','FAILED','CANCELLED','TIMEOUT','OUT_OF_MEMORY','NODE_FAIL','PREEMPTED','BOOT_FAIL','DEADLINE','REVOKED'}:
                                raise ValueError('Output is not ready; wait until the job finishes')
                            dest = Path(request['destination'])
                            # Stage bounded output first; never leave a partial destination file.
                            with tempfile.TemporaryDirectory() as tmp:
                                staged = Path(tmp)/'diagnostic.out'
                                slurm.download(job,staged)
                                with dest.open('xb') as out: out.write(staged.read_bytes())
                    value = jobs.list()
                else: raise ValueError('Unsupported diagnostic operation')
                emit(event='result',value=value)
            except FileNotFoundError:
                emit(event='error',message='Output file does not exist (job may have ended before execution).',jobs=jobs.list())
            except FileExistsError:
                emit(event='error',message='Destination already exists; choose a new filename.',jobs=jobs.list())
            except Exception as exc:
                if not ssh.transport.is_active():
                    raise RuntimeError('SSH disconnected; reconnect to continue') from None
                emit(event='error',message=str(exc)[:500],jobs=jobs.list())
    except EOFError: pass
    except Exception as exc:
        # Authentication errors can contain server-controlled text; do not echo credentials.
        emit(event='fatal',message=str(exc)[:500] if isinstance(exc,(ValueError,RuntimeError,FileNotFoundError)) else ('Install requirements-hpc.txt in the project .venv.' if isinstance(exc,ModuleNotFoundError) else 'SSH connection failed. Check key, known_hosts, network and MFA.'))
    finally:
        if ssh: ssh.close()
        if jobs: jobs.db.close()


if __name__ == '__main__': serve()
