"""Opt-in Nibi diagnostic transport. No scientific execution or automatic retries."""
from dataclasses import dataclass
import re
import shlex

@dataclass(frozen=True)
class Profile:
    username: str
    account: str
    host: str = 'nibi.alliancecan.ca'
    def __post_init__(self):
        if self.host != 'nibi.alliancecan.ca':
            raise ValueError('Only Nibi is supported by this diagnostic')
        for value in (self.username, self.account):
            if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]{0,63}', value):
                raise ValueError('Invalid username or allocation')

class SlurmDiagnostic:
    def __init__(self, transport, profile):
        self.transport, self.profile = transport, profile
    def submit(self):
        script = 'set -e; hostname; nvidia-smi; echo HULAB_REMOTE_DIAGNOSTIC_OK'
        args = ['sbatch','--parsable','--account='+self.profile.account,
                '--partition=gpubase_bygpu_b1','--gpus=h100:1','--cpus-per-task=2',
                '--mem=8G','--time=00:05:00','--job-name=hulab-remote-test',
                '--output=hulab-remote-test-%j.out','--wrap='+script]
        result = self.transport.run('cd "$HOME/hulab" && '+shlex.join(args)).strip()
        if not re.fullmatch(r'[0-9]+(?:;[A-Za-z0-9_.-]+)?',result):
            raise RuntimeError('Submission response unclear; inspect queue before retrying')
        return result.split(';')[0]
    @staticmethod
    def job_id(job):
        if not re.fullmatch(r'[0-9]{1,20}',job): raise ValueError('Invalid job ID')
        return job
    def status(self, job):
        job=self.job_id(job)
        return self.transport.run(f'squeue -h -j {job} -o "%i|%T|%R"; sacct -X -n -P -j {job} --format=JobID,State,ExitCode')
    def cancel(self, job):
        return self.transport.run('scancel '+self.job_id(job))
    def download(self, job, destination):
        job=self.job_id(job)
        self.transport.download(f'hulab/hulab-remote-test-{job}.out',destination)
