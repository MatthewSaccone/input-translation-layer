"""Explicit terminal-only diagnostic; no automatic job submission."""
import argparse
from pathlib import Path
from core.execution.hpc import Profile, SlurmDiagnostic
from core.execution.ssh import SSHSession

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--username',required=True); p.add_argument('--account',required=True)
    p.add_argument('--key',type=Path); p.add_argument('--known-hosts',type=Path,default=Path.home()/'.ssh'/'known_hosts')
    args=p.parse_args(); profile=Profile(args.username,args.account)
    with SSHSession(profile,args.known_hosts,args.key) as ssh:
        print(ssh.run('hostname; whoami'))
        jobs=SlurmDiagnostic(ssh,profile); owned=set()
        while True:
            parts=input('submit | status JOB | cancel JOB | download JOB | exit > ').split()
            if not parts or parts==['exit']: break
            try:
                if parts==['submit']:
                    if input('Submit one H100 diagnostic job? [y/N] ').lower()=='y':
                        job=jobs.submit(); owned.add(job); print('Job:',job)
                elif len(parts)==2 and parts[1] in owned:
                    op,job=parts
                    if op=='status': print(jobs.status(job))
                    elif op=='cancel': print(jobs.cancel(job))
                    elif op=='download':
                        dest=Path(f'hulab-remote-test-{job}.out'); jobs.download(job,dest); print(dest)
                    else: print('Unknown command')
                else: print('Use a job ID submitted in this session.')
            except Exception as exc: print('Operation failed:',exc)
if __name__=='__main__': main()
