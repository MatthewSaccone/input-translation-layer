import pytest
from core.execution.hpc import Profile, SlurmDiagnostic
class Fake:
    def __init__(self): self.commands=[]
    def run(self,cmd): self.commands.append(cmd); return '123;nibi\n'
    def download(self,remote,dest): self.commands.append((remote,dest))
def test_submit():
    f=Fake(); s=SlurmDiagnostic(f,Profile('user','rrg-test_gpu')); assert s.submit()=='123'; assert '--gpus=h100:1' in f.commands[0]; assert '--parsable' in f.commands[0]
def test_job_operations():
    f=Fake(); s=SlurmDiagnostic(f,Profile('user','account')); s.status('123'); s.cancel('123'); s.download('123','log'); assert f.commands[-1]==('hulab/hulab-remote-test-123.out','log')
@pytest.mark.parametrize('bad',['1;ls','-1','../1',''])
def test_invalid_job(bad):
    f=Fake(); s=SlurmDiagnostic(f,Profile('user','account'))
    for fn in (s.status,s.cancel):
        with pytest.raises(ValueError): fn(bad)
    assert not f.commands
@pytest.mark.parametrize('bad',['-x','a;ls','a b'])
def test_invalid_profile(bad):
    with pytest.raises(ValueError): Profile('user',bad)
def test_unclear_submission():
    f=Fake(); f.run=lambda cmd:'unexpected'; s=SlurmDiagnostic(f,Profile('user','account'))
    with pytest.raises(RuntimeError): s.submit()
