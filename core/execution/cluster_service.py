"""Application-wide Compute Canada session for the local workbench (Nibi, diagnostic jobs only).

One authenticated SSH session is owned by this object, i.e. by the backend process, not by any window.
Credentials (key passphrase, Duo answers) are passed straight to the SSH transport and never stored,
logged or returned in state. No algorithm is deployed or dispatched from here.
"""
import os
import re
import sqlite3
import tempfile
import threading
import json
from datetime import datetime, timezone
from pathlib import Path
from types import SimpleNamespace

from core.execution.desktop_hpc import parse_status
from core.execution.hpc import Profile, SlurmDiagnostic
from core.execution import remote_deploy as rd
import shlex

# Nibi is the primary cluster (the rrg-hup GPU allocation). Fir and Rorqual are explicit backups: the person picks
# them in Settings; the app never switches cluster by itself. gres/partition/session_gpu are what the job requests.
CLUSTERS = [
    {'id': 'nibi', 'name': 'Nibi', 'host': 'nibi.alliancecan.ca', 'gpu': 'h100', 'gres': 'h100:1', 'partition': 'gpubase_bygpu_b1',
     'session_gpu': 'nvidia_h100_80gb_hbm3_1g.10gb', 'autoSession': True, 'backup': False},
    {'id': 'fir', 'name': 'Fir', 'host': 'fir.alliancecan.ca', 'gpu': 'h100', 'gres': 'h100:1', 'partition': '',
     'session_gpu': 'h100', 'autoSession': False, 'backup': True},
    {'id': 'rorqual', 'name': 'Rorqual', 'host': 'rorqual.alliancecan.ca', 'gpu': 'h100', 'gres': 'h100:1', 'partition': '',
     'session_gpu': 'h100', 'autoSession': False, 'backup': True},
]
HOST = CLUSTERS[0]['host']  # default / backwards compatible name
TERMINAL = {'COMPLETED', 'FAILED', 'CANCELLED', 'TIMEOUT', 'OUT_OF_MEMORY', 'NODE_FAIL', 'PREEMPTED', 'BOOT_FAIL', 'DEADLINE', 'REVOKED'}
USERNAME = re.compile(r'^[a-z_][a-z0-9_.-]{0,31}$')
ALLOCATION = re.compile(r'^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$')
SETTING_KEYS = ('username', 'clusterID', 'customHost', 'allocation', 'root', 'modules', 'keyPath')
DEPLOYMENTS = [(i, m['name']) for i, m in rd.MODELS.items()]
ACTIVE = ('UPLOADING', 'JOB')


class ClusterError(ValueError):
    """A user-facing, safe error message."""


def _default_ssh(profile, known_hosts, key, prompt_handler):
    from core.execution.ssh import SSHSession
    return SSHSession(profile, known_hosts, key, prompt_handler=prompt_handler)


class ClusterService:
    def __init__(self, directory, ssh_factory=_default_ssh, known_hosts=None, prompt_timeout=300, sources=None):
        self.dir = Path(directory)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.settings_path = self.dir / 'compute-canada.json'
        self.known_hosts = Path(known_hosts) if known_hosts else Path.home() / '.ssh' / 'known_hosts'
        self.ssh_factory = ssh_factory
        self.prompt_timeout = prompt_timeout
        self.mutex = threading.RLock()
        self.op_lock = threading.Lock()
        self.db = sqlite3.connect(self.dir / 'compute-canada-jobs.sqlite3', check_same_thread=False)
        self.db.execute('CREATE TABLE IF NOT EXISTS cluster_jobs (owner TEXT, job TEXT, account TEXT, submitted TEXT, state TEXT, detail TEXT, PRIMARY KEY(owner,job))')
        self.db.execute('CREATE TABLE IF NOT EXISTS cluster_deployments (owner TEXT, model TEXT, job TEXT, state TEXT, detail TEXT, deployed_at TEXT, updated TEXT, PRIMARY KEY(owner,model))')
        self.db.execute('CREATE TABLE IF NOT EXISTS cluster_job_labels (owner TEXT, job TEXT, label TEXT, log_path TEXT, PRIMARY KEY(owner,job))')
        self.db.commit()
        self.ssh_lock = threading.RLock()  # serialises the research runner's commands on the shared session
        self.sources = sources or {}
        self.remote_env = None
        self.on_connected = None  # set by the research runner to start its GPU session
        self.settings = {'username': '', 'clusterID': 'nibi', 'customHost': '', 'allocation': '', 'root': '', 'modules': '', 'keyPath': ''}
        self._load()
        self.ssh = None
        self.connection = 'disconnected'
        self.failure = ''
        self.message = ''
        self.log = ''
        self.busy = ''
        self.prompt = None
        self.answer = None
        self.answer_event = threading.Event()
        self.generation = 0
        self.allocations = []
        self.allocations_loaded = False
        self.allocation_error = ''
        self.last_refresh = None
        self.connected_user = ''

    # ----- persistence of non-secret settings
    def _load(self):
        try:
            saved = json.loads(self.settings_path.read_text('utf-8'))
            for k in SETTING_KEYS:
                if isinstance(saved.get(k), str):
                    self.settings[k] = saved[k]
        except (OSError, ValueError):
            pass

    def _save(self):
        tmp = self.settings_path.with_suffix('.tmp')
        tmp.write_text(json.dumps(self.settings, indent=2), 'utf-8')
        os.replace(tmp, self.settings_path)
        try:
            os.chmod(self.settings_path, 0o600)
        except OSError:
            pass

    def _apply(self, changes):
        if changes is None:
            return
        if not isinstance(changes, dict) or set(changes) - set(SETTING_KEYS) or any(not isinstance(v, str) for v in changes.values()):
            raise ClusterError('Invalid settings')
        new = {**self.settings, **{k: v.strip() for k, v in changes.items()}}
        known = {c['id']: c for c in CLUSTERS}
        if new['clusterID'] == 'other':
            match = [c for c in CLUSTERS if c['host'] == new['customHost'].lower()]
            if not match:
                raise ClusterError('Supported clusters: ' + ', '.join(c['host'] for c in CLUSTERS) + '.')
            new['clusterID'] = match[0]['id']
        if new['clusterID'] not in known:
            raise ClusterError('Unknown cluster')
        if new['username'] and not USERNAME.match(new['username']):
            raise ClusterError('Invalid username')
        if new['allocation'] and not ALLOCATION.match(new['allocation']):
            raise ClusterError('Invalid allocation')
        if len(new['keyPath']) > 512 or len(new['root']) > 256 or len(new['modules']) > 256 or len(new['customHost']) > 253:
            raise ClusterError('A setting is too long')
        identity_changed = (new['username'], new['clusterID']) != (self.settings['username'], self.settings['clusterID'])
        if new['clusterID'] != self.settings['clusterID'] and self.connection == 'connecting':
            raise ClusterError('Cancel the connection attempt before switching cluster.')
        if new['clusterID'] != self.settings['clusterID']:
            new['allocation'] = ''  # allocations belong to one cluster's accounts; choose again
        if identity_changed and self.connection == 'connected':
            raise ClusterError('Disconnect before changing the account.')
        if identity_changed:
            self.allocations, self.allocations_loaded, self.allocation_error = [], False, ''
        self.settings = new
        self._save()

    # ----- state for the panel
    @property
    def cluster(self):
        return next((c for c in CLUSTERS if c['id'] == self.settings['clusterID']), CLUSTERS[0])

    @property
    def host(self):
        return self.cluster['host']

    def _owner(self):
        # Jobs, deployments and labels are stored per cluster, so a backup cluster never shows Nibi's state.
        return self.host + '|' + self.settings['username']

    def _jobs(self):
        rows = self.db.execute('SELECT job,account,submitted,state,detail FROM cluster_jobs WHERE owner=? ORDER BY submitted DESC', (self._owner(),)).fetchall()
        mine = self.connection == 'connected' and self.connected_user == self.settings['username']
        names = {job: rd.MODELS[m]['name'] for m, job in self.db.execute('SELECT model,job FROM cluster_deployments WHERE owner=? AND job IS NOT NULL', (self._owner(),)) if m in rd.MODELS}
        labels = {job: label for job, label in self.db.execute('SELECT job,label FROM cluster_job_labels WHERE owner=?', (self._owner(),))}
        return [{'id': j, 'summary': labels.get(j) or (('Deploy ' + names[j]) if j in names else 'H100 diagnostic'), 'label': s, 'state': s, 'slurmID': j, 'user': self.settings['username'], 'cluster': self.cluster['id'],
                 'gpu': self.cluster['gpu'].upper(), 'timeLimit': '' if j in labels else '00:05:00', 'elapsed': '', 'reason': d if s not in ('COMPLETED',) else '', 'finished': s in TERMINAL,
                 'currentAccount': mine, 'hasResult': False, 'candidates': 0, 'submitted': sub, 'allocation': acct} for j, acct, sub, s, d in rows]

    def state(self):
        with self.mutex:
            s = dict(self.settings)
            return {
                'settings': s, 'clusters': CLUSTERS, 'connection': self.connection, 'failure': self.failure,
                'destination': (s['username'] + '@' + self.host) if s['username'] else '',
                'allocationChoices': list(self.allocations), 'allocationsLoading': False,
                'allocationsLoaded': self.allocations_loaded, 'allocationError': self.allocation_error,
                'jobs': self._jobs(), 'busy': self.busy, 'canStopDeployment': False, 'message': self.message, 'log': self.log,
                'lastRefresh': self.last_refresh, 'root': 'hulab', 'displayRoot': self._display_root(), 'deploymentsLoaded': True,
                'deployProgress': self._progress(), 'deletingDeployment': None, 'prompt': self.prompt,
                'deployments': self._deployments(),
            }

    def _display_root(self):
        try:
            return self._remote_root()
        except rd.DeployError:
            return self.settings['root'] or '$SCRATCH/hulab'

    def _records(self):
        rows = self.db.execute('SELECT model,job,state,detail,deployed_at FROM cluster_deployments WHERE owner=?', (self._owner(),)).fetchall()
        return {m: {'job': j, 'state': st, 'detail': d, 'deployedAt': at} for m, j, st, d, at in rows}

    def _progress(self):
        for m, r in self._records().items():
            if r['state'] in ACTIVE:
                return {'model': m, 'step': r['detail']}
        return None

    def _source_problem(self, model):
        src = self.sources.get(model)
        try:
            rd.manifest(src() if callable(src) else src)
        except rd.DeployError as exc:
            return str(exc)
        except Exception:
            return 'The RL-Diffusion source folder was not found next to the app (the same folder the local runs use).'
        return ''

    def _deployments(self):
        recs = self._records()
        try: root = self._remote_root()
        except rd.DeployError: root = None
        out = []
        for model, name in DEPLOYMENTS:
            r = recs.get(model)
            problem = rd.MODELS[model].get('unsupported') or self._source_problem(model)
            out.append({'id': model, 'name': name, 'folder': (root + '/models/' + model) if root else 'models/' + model,
                        'deployed': bool(r and r['state'] == 'DEPLOYED'), 'present': bool(r), 'deployedAt': r and r['deployedAt'],
                        'source': 'uploaded', 'localProblem': problem, 'detail': (r or {}).get('detail', '')})
        return out

    # ----- actions
    def handle(self, body):
        try:
            return self._handle(body)
        except rd.DeployError as exc:
            raise ClusterError(str(exc)) from None

    def _handle(self, body):
        if not isinstance(body, dict) or not isinstance(body.get('action'), str):
            raise ClusterError('Invalid request')
        action = body['action']
        with self.mutex:
            self.message = '' if action not in ('state',) else self.message
        if action == 'state':
            return self.state()
        if action == 'save':
            with self.mutex:
                self._apply(body.get('changes'))
                self.message = 'Settings saved.'
        elif action == 'connect':
            with self.mutex:
                self._apply(body.get('changes'))
                self._start_connect()
        elif action == 'cancelConnect':
            self._cancel_connect()
        elif action == 'answer':
            self._answer(body.get('answers'))
        elif action == 'disconnect':
            self.disconnect()
        elif action in ('refresh', 'refreshAllocations'):
            self._guarded(action)
        elif action in ('submit', 'cancelJob', 'log'):
            self._guarded(action, body.get('jobId'))
        elif action == 'forget':
            job = SlurmDiagnostic.job_id(str(body.get('jobId', '')))
            with self.mutex:
                row = self.db.execute('SELECT state FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)).fetchone()
                if row and row[0] in TERMINAL:
                    self.db.execute('DELETE FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)); self.db.commit()
        elif action == 'refreshDeployments':
            self._guarded('refresh')
        elif action == 'deploy':
            self._start_deploy(body.get('modelId'))
        elif action == 'deleteDeployment':
            self._guarded('deleteDeployment', body.get('modelId'))
        elif action in ('terminal', 'fetch', 'openResult', 'showInFinder', 'stop'):
            with self.mutex:
                self.message = 'Not available in this build.'
        else:
            raise ClusterError('Unsupported action')
        return self.state()

    def _start_connect(self):
        if self.connection in ('connecting', 'connected'):
            return
        s = self.settings
        if not s['username']:
            raise ClusterError('Enter your Alliance username first.')
        self.generation += 1
        gen = self.generation
        self.connection, self.failure, self.message = 'connecting', '', ''
        threading.Thread(target=self._connect, args=(gen, s['username'], s['keyPath']), daemon=True).start()

    def _connect(self, gen, username, key):
        ssh = None
        try:
            profile = SimpleNamespace(host=self.host, username=username)
            key_file = self._key_file(key)
            ssh = self.ssh_factory(profile, self.known_hosts, key_file, lambda t, i, q: self._ask(gen, t, i, q))
            identity = ssh.run('hostname; whoami').strip().splitlines()
            if not identity or identity[-1] != username:
                raise ClusterError('Remote identity does not match the username.')
            with self.mutex:
                if gen != self.generation:
                    raise ClusterError('cancelled')
                self.ssh, self.connection, self.connected_user = ssh, 'connected', username
                self.message = 'Connected to ' + self.host + '.'
                ssh = None
            self._read_env()
            self._load_allocations()
            if self.on_connected:
                self._after_connect()
        except BaseException as exc:
            with self.mutex:
                if gen == self.generation:
                    self.connection, self.failure = 'failed', self._safe(exc)
                    if self.failure == 'cancelled':
                        self.connection, self.failure = 'disconnected', ''
        finally:
            with self.mutex:
                self.prompt = None
            if ssh is not None:
                try: ssh.close()
                except Exception: pass

    @staticmethod
    def _key_file(key):
        """The key to log in with. A blank field means the standard OpenSSH key; it never falls back to a password."""
        if key:
            path = os.path.expanduser(key)
            if not Path(path).is_file():
                raise ClusterError('SSH key file not found: ' + key)
            return path
        for name in ('id_ed25519', 'id_ecdsa', 'id_rsa'):
            candidate = Path.home() / '.ssh' / name
            if candidate.is_file():
                return str(candidate)
        raise ClusterError('No SSH key found in ~/.ssh. Enter the path of your Alliance key in the SSH key file field.')

    def _after_connect(self):
        try:
            note = self.on_connected()
        except Exception as exc:  # the connection itself is fine, so only report this
            note = 'The GPU session did not start: ' + self._safe(exc)
        if note:
            with self.mutex:
                self.message = 'Connected to ' + self.host + '. ' + note

    def _read_env(self):
        try:
            out = self.ssh.run('printf "%s\\n%s\\n" "$HOME" "$SCRATCH"').splitlines()
            self.remote_env = (out[0].strip() if out else '', out[1].strip() if len(out) > 1 else '')
        except Exception:
            self.remote_env = None

    def _remote_root(self):
        if not self.remote_env:
            raise rd.DeployError('Connect to the cluster first.')
        return rd.resolve_root(self.settings['root'], *self.remote_env)

    @staticmethod
    def _safe(exc):
        if isinstance(exc, ModuleNotFoundError):
            return 'Install requirements-hpc.txt in the project .venv (python -m pip install -r requirements-hpc.txt).'
        if isinstance(exc, (ClusterError, rd.DeployError, RuntimeError, ValueError, TimeoutError)):
            return str(exc)[:300]
        if type(exc).__name__ == 'AuthenticationException':
            return 'SSH authentication failed. Check your username, key and Duo approval.'
        return 'SSH connection failed. Check the key, known_hosts entry, network and MFA.'

    def _ask(self, gen, title, instructions, questions):
        if not questions:
            return []
        with self.mutex:
            if gen != self.generation:
                raise RuntimeError('cancelled')
            self.answer = None
            self.answer_event.clear()
            self.prompt = {'id': os.urandom(6).hex(), 'title': title or 'Authentication', 'instructions': instructions or '',
                           'questions': [{'text': q, 'echo': bool(e)} for q, e in questions]}
        got = self.answer_event.wait(self.prompt_timeout)
        with self.mutex:
            answers, self.answer, self.prompt = self.answer, None, None
            if not got or answers is None or gen != self.generation:
                raise RuntimeError('Authentication cancelled or timed out')
            if len(answers) != len(questions):
                raise RuntimeError('Authentication cancelled or invalid response')
            return answers

    def _answer(self, answers):
        if not isinstance(answers, list) or any(not isinstance(a, str) or len(a) > 4096 for a in answers):
            raise ClusterError('Invalid response')
        with self.mutex:
            if not self.prompt:
                raise ClusterError('No authentication prompt is waiting.')
            self.answer = answers
        self.answer_event.set()

    def _cancel_connect(self):
        with self.mutex:
            if self.connection == 'connecting':
                self.generation += 1
                self.connection, self.failure, self.prompt = 'disconnected', '', None
        self.answer_event.set()

    def disconnect(self):
        with self.mutex:
            self.generation += 1
            ssh, self.ssh = self.ssh, None
            self.connection, self.connected_user, self.prompt, self.remote_env = 'disconnected', '', None, None
            self.message = 'Disconnected. Submitted jobs keep running on the cluster.'
        self.answer_event.set()
        if ssh is not None:
            try: ssh.close()
            except Exception: pass

    close = disconnect

    def _live(self):
        ssh = self.ssh
        if ssh is None or self.connection != 'connected':
            raise ClusterError('Not connected. Connect first.')
        t = ssh.transport
        if not (t and t.is_active() and t.is_authenticated()):
            self.disconnect()
            raise ClusterError('SSH disconnected; reconnect to continue.')
        return ssh

    def _guarded(self, action, job=None):
        if not self.op_lock.acquire(blocking=False):
            raise ClusterError('Another cluster operation is running.')
        try:
            with self.mutex:
                self.busy = {'submit': 'Submitting the H100 diagnostic…', 'log': 'Reading the job log…'}.get(action, 'Talking to the cluster…')
            ssh = self._live()
            getattr(self, '_op_' + action)(ssh, job)
        except ClusterError:
            raise
        except Exception as exc:
            with self.mutex:
                if ssh_dead(self.ssh): self.connection = 'disconnected'
            raise ClusterError(self._safe(exc) if isinstance(exc, (RuntimeError, ValueError, TimeoutError, rd.DeployError)) else 'The cluster operation failed.')
        finally:
            with self.mutex:
                self.busy = ''
            self.op_lock.release()

    def _slurm(self, ssh):
        s = self.settings
        if not s['allocation']:
            raise ClusterError('Choose and save an allocation first.')
        return SlurmDiagnostic(ssh, Profile(s['username'], s['allocation']))

    def _registered(self, job):
        job = SlurmDiagnostic.job_id(str(job or ''))
        if not self.db.execute('SELECT 1 FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), job)).fetchone():
            raise ClusterError('Job is not registered to this account.')
        return job

    def _update(self, job, status):
        self.db.execute('UPDATE cluster_jobs SET state=?,detail=? WHERE owner=? AND job=?', (status['state'], status['detail'], self._owner(), job))
        self.db.commit()

    def _op_submit(self, ssh, _):
        job = self._slurm(ssh).submit()
        with self.mutex:
            self.db.execute('INSERT OR REPLACE INTO cluster_jobs VALUES (?,?,?,?,?,?)', (self._owner(), job, self.settings['allocation'], datetime.now(timezone.utc).isoformat(), 'PENDING', 'Submitted'))
            self.db.commit()
            self.message = 'Submitted diagnostic job ' + job + '.'

    def _op_cancelJob(self, ssh, job):
        job = self._registered(job)
        self._slurm(ssh).cancel(job)
        with self.mutex:
            self._update(job, {'state': 'CANCELLING', 'detail': 'Cancellation requested'})

    def _op_refresh(self, ssh, _):
        slurm = self._slurm(ssh) if self.settings['allocation'] else None
        if slurm:
            for j in [j for j in self._jobs() if not j['finished']]:
                self._update(j['id'], parse_status(slurm.status(j['id'])))
        self._sync_deployments(ssh)
        with self.mutex:
            self.last_refresh = datetime.now(timezone.utc).isoformat()

    # ----- remote deployment (RL-Diffusion only; each deployment is proven by a GPU smoke test)
    def _source(self, model):
        src = self.sources.get(model)
        return src() if callable(src) else src

    def _set_dep(self, model, state, detail, job=None, deployed_at=None):
        with self.mutex:
            now = datetime.now(timezone.utc).isoformat()
            old = self.db.execute('SELECT job,deployed_at FROM cluster_deployments WHERE owner=? AND model=?', (self._owner(), model)).fetchone()
            job = job if job is not None else (old[0] if old else None)
            at = deployed_at if deployed_at is not None else ((old[1] if old and state == 'DEPLOYED' else None))
            self.db.execute('INSERT OR REPLACE INTO cluster_deployments VALUES (?,?,?,?,?,?,?)', (self._owner(), model, job, state, detail[:300], at, now))
            self.db.commit()

    def _start_deploy(self, model):
        if model not in rd.MODELS:
            raise ClusterError('Unknown model.')
        if rd.MODELS[model].get('unsupported'):
            raise ClusterError(rd.MODELS[model]['unsupported'])
        if self.connection != 'connected':
            raise ClusterError('Connect to the cluster first.')
        if not self.settings['allocation']:
            raise ClusterError('Choose and save an allocation first.')
        problem = self._source_problem(model)
        if problem:
            raise ClusterError(problem)
        if self._progress():
            raise ClusterError('A deployment is already in progress.')
        self._remote_root()
        rd.parse_modules(self.settings['modules'])
        if not self.op_lock.acquire(blocking=False):
            raise ClusterError('Another cluster operation is running.')
        self._set_dep(model, 'UPLOADING', 'Preparing upload')
        with self.mutex:
            self.busy = 'Uploading ' + rd.MODELS[model]['name'] + '…'
        threading.Thread(target=self._deploy, args=(model,), daemon=True).start()

    def _deploy(self, model):
        try:
            ssh = self._live()
            files = rd.manifest(self._source(model))
            expected = rd.hashes(files)
            mdir = self._remote_root() + '/models/' + model
            dirs = sorted({mdir} | {mdir + '/' + rel.rsplit('/', 1)[0] for rel in files if '/' in rel})
            ssh.run('mkdir -p ' + ' '.join(shlex.quote(d) for d in dirs))
            for n, (rel, path) in enumerate(files.items(), 1):
                with self.mutex:
                    self.busy = f'Uploading {rd.MODELS[model]["name"]}: file {n} of {len(files)}'
                self._set_dep(model, 'UPLOADING', f'Uploading file {n} of {len(files)}')
                ssh.upload(path, mdir + '/' + rel)
            script = rd.deploy_script(mdir, rd.parse_modules(self.settings['modules']), expected)
            ssh.upload_bytes(script.encode(), mdir + '/deploy.sh')
            args = ['sbatch', '--parsable', '--account=' + self.settings['allocation'], *(['--partition=' + self.cluster['partition']] if self.cluster['partition'] else []), '--gpus=' + self.cluster['gres'],
                    '--cpus-per-task=4', '--mem=16G', '--time=00:30:00', '--job-name=hulab-deploy-' + model, '--chdir=' + mdir,
                    '--output=' + mdir + '/deploy-%j.out', mdir + '/deploy.sh']
            out = ssh.run(shlex.join(args)).strip()
            if not re.fullmatch(r'[0-9]+(?:;[A-Za-z0-9_.-]+)?', out):
                raise RuntimeError('Submission response unclear; inspect the queue before retrying.')
            job = out.split(';')[0]
            with self.mutex:
                self.db.execute('INSERT OR REPLACE INTO cluster_jobs VALUES (?,?,?,?,?,?)', (self._owner(), job, self.settings['allocation'], datetime.now(timezone.utc).isoformat(), 'PENDING', 'Submitted'))
                self.db.commit()
                self.message = 'Deployment job ' + job + ' submitted. It builds the environment and runs a GPU smoke test.'
            self._set_dep(model, 'JOB', 'Job ' + job + ' queued: building the environment and running a GPU smoke test', job=job)
        except BaseException as exc:
            self._set_dep(model, 'FAILED', 'Deployment did not start: ' + self._safe(exc))
        finally:
            with self.mutex:
                self.busy = ''
            self.op_lock.release()

    def _sync_deployments(self, ssh):
        for model, r in self._records().items():
            if model not in rd.MODELS or rd.MODELS[model].get('unsupported'):
                continue
            if r['state'] != 'JOB':
                continue
            row = self.db.execute('SELECT state,detail FROM cluster_jobs WHERE owner=? AND job=?', (self._owner(), r['job'])).fetchone()
            if not row or row[0] not in TERMINAL:
                if row:
                    self._set_dep(model, 'JOB', f'Job {r["job"]}: {row[0].lower()}' + (f' ({row[1]})' if row[1] and row[1] != 'Submitted' else ''))
                continue
            if row[0] != 'COMPLETED':
                self._set_dep(model, 'FAILED', f'Deployment job {r["job"]} ended as {row[0]}. Open its log from the Jobs tab.')
                continue
            try:
                expected = rd.hashes(rd.manifest(self._source(model)))
            except rd.DeployError as exc:
                self._set_dep(model, 'FAILED', 'Cannot verify: ' + str(exc)); continue
            mdir = self._remote_root() + '/models/' + model
            try: text = ssh.run('cat -- ' + shlex.quote(mdir + '/' + rd.MARKER))
            except RuntimeError: text = ''
            ok, detail, marker = rd.verify_marker(text, expected, r['job'])
            self._set_dep(model, 'DEPLOYED' if ok else 'FAILED', detail, deployed_at=(marker or {}).get('finished') if ok else None)

    def _op_deleteDeployment(self, ssh, model):
        if model not in rd.MODELS or rd.MODELS[model].get('unsupported'):
            raise ClusterError('Unknown model.')
        if self._progress():
            raise ClusterError('Wait for the running deployment to finish, or cancel its job first.')
        mdir = self._remote_root() + '/models/' + model
        if not rd.PATH_RE.match(mdir) or not mdir.endswith('/models/' + model):
            raise ClusterError('Unsafe path.')
        ssh.run('rm -rf -- ' + shlex.quote(mdir))
        with self.mutex:
            self.db.execute('DELETE FROM cluster_deployments WHERE owner=? AND model=?', (self._owner(), model))
            self.db.commit()
            self.message = 'Deleted ' + mdir + '. Job files and results are stored separately.'

    # ----- narrow interface used by the research runner (core/execution/cluster_runs.py)
    def run_readiness(self, model):
        """Cheap check, no network: can a run be submitted right now? {'ready', 'reason', 'allocation'}."""
        s = self.settings
        if model not in rd.MODELS or rd.MODELS[model].get('unsupported'):
            return {'ready': False, 'reason': 'This algorithm cannot run on Compute Canada.', 'allocation': ''}
        if self.connection != 'connected' or self.connected_user != s['username']:
            return {'ready': False, 'allocation': '', 'reason': 'Compute Canada is not connected. Open Settings \u2192 Compute Canada, connect, then send the request again.'}
        if not s['allocation']:
            return {'ready': False, 'allocation': '', 'reason': 'No allocation is saved. Choose one in Settings \u2192 Compute Canada and press Save settings.'}
        rec = self._records().get(model)
        if not rec or rec['state'] != 'DEPLOYED':
            return {'ready': False, 'allocation': s['allocation'], 'reason': rd.MODELS[model]['name'] + ' is not deployed on ' + self.cluster['name'] + '. In Settings \u2192 Compute Canada press Deploy, wait for the job, then press Check deployments.'}
        return {'ready': True, 'reason': None, 'allocation': s['allocation']}

    def run_context(self, model):
        """Everything one run needs, or ClusterError saying what to do first."""
        ready = self.run_readiness(model)
        if not ready['ready']:
            raise ClusterError(ready['reason'])
        ssh = self._live()
        try:
            root = self._remote_root()
            modules = rd.parse_modules(self.settings['modules'])
            expected = rd.hashes(rd.manifest(self._source(model)))
        except rd.DeployError as exc:
            raise ClusterError(str(exc)) from None
        with self.mutex:
            return SimpleNamespace(ssh=ssh, root=root, modules=modules, expected=expected, allocation=self.settings['allocation'],
                                   username=self.settings['username'])

    def live_ssh(self):
        return self._live()

    def register_run_job(self, job, label, log_path):
        with self.mutex:
            self.db.execute('INSERT OR REPLACE INTO cluster_jobs VALUES (?,?,?,?,?,?)', (self._owner(), job, self.settings['allocation'], datetime.now(timezone.utc).isoformat(), 'PENDING', 'Submitted'))
            self.db.execute('INSERT OR REPLACE INTO cluster_job_labels VALUES (?,?,?,?)', (self._owner(), job, label, log_path))
            self.db.commit()

    def note_run_job(self, job, state, detail=''):
        with self.mutex:
            self._update(job, {'state': state, 'detail': detail[:300]})

    def _op_refreshAllocations(self, ssh, _):
        self._load_allocations(ssh)

    def _op_log(self, ssh, job):
        job = self._registered(job)
        slurm = self._slurm(ssh)
        status = parse_status(slurm.status(job))
        with self.mutex:
            self._update(job, status)
        lab = self.db.execute('SELECT log_path FROM cluster_job_labels WHERE owner=? AND job=?', (self._owner(), job)).fetchone()
        if lab and lab[0] and rd.PATH_RE.match(lab[0]):
            try: text = ssh.run('tail -c 100000 -- ' + shlex.quote(lab[0]))
            except RuntimeError: raise ClusterError('No output yet for this run.')
            with self.mutex:
                self.log = text
            return
        dep = self.db.execute('SELECT model FROM cluster_deployments WHERE owner=? AND job=?', (self._owner(), job)).fetchone()
        if dep:
            path = self._remote_root() + '/models/' + dep[0] + '/deploy-' + job + '.out'
            try: text = ssh.run('tail -c 100000 -- ' + shlex.quote(path))
            except RuntimeError: raise ClusterError('No output yet for this deployment job.')
            with self.mutex:
                self.log = text
            return
        if status['state'] not in TERMINAL:
            raise ClusterError('Output is not ready; wait until the job finishes.')
        with tempfile.TemporaryDirectory() as tmp:
            staged = Path(tmp) / 'diagnostic.out'
            try:
                slurm.download(job, staged)
            except FileNotFoundError:
                raise ClusterError('Output file does not exist (the job may have ended before running).')
            text = staged.read_text('utf-8', errors='replace')
        with self.mutex:
            self.log = text[:100_000]

    def _load_allocations(self, ssh=None):
        try:
            ssh = ssh or self._live()
            out = ssh.run('sacctmgr -nP show assoc user=$USER format=account')
            found = sorted({l.strip() for l in out.splitlines() if ALLOCATION.match(l.strip())})
            with self.mutex:
                self.allocations, self.allocations_loaded, self.allocation_error = found, True, '' if found else 'No allocations were listed for this account.'
        except Exception:
            with self.mutex:
                self.allocations_loaded = True
                self.allocation_error = 'Could not list allocations; the saved allocation is kept.'
                if self.settings['allocation'] and self.settings['allocation'] not in self.allocations:
                    self.allocations = [self.settings['allocation']]


def ssh_dead(ssh):
    try:
        return ssh is None or not ssh.transport.is_active()
    except Exception:
        return True
