import json
import threading
import time
import pytest
from core.execution.cluster_service import ClusterService, ClusterError


class FakeTransport:
    def __init__(self): self.alive = True
    def is_active(self): return self.alive
    def is_authenticated(self): return self.alive


class FakeSSH:
    commands = []
    sched = ''
    def __init__(self, profile, known_hosts, key, prompt_handler=None):
        self.transport = FakeTransport()
        self.closed = False
        if prompt_handler:
            self.answers = prompt_handler('Duo', 'Approve', [('Passcode: ', False)])
    def run(self, cmd):
        FakeSSH.commands.append(cmd)
        if cmd.startswith('hostname'): return 'nibi-login\nmatt\n'
        if 'sacctmgr' in cmd: return 'def-x_gpu\nrrg-y_gpu\n\n'
        if cmd.startswith('cd "$HOME/hulab" && sbatch'): return '123456\n'
        if 'squeue' in cmd: return FakeSSH.sched
        if cmd.startswith('scancel'): return ''
        return ''
    def download(self, remote, dest):
        open(dest, 'xb').write(b'diag ok\n')
    def close(self): self.closed = True


def make(tmp_path, factory=FakeSSH):
    FakeSSH.commands.clear(); FakeSSH.sched = ''
    return ClusterService(tmp_path, ssh_factory=factory, known_hosts=tmp_path / 'kh', prompt_timeout=5)


def wait(svc, cond, t=3):
    end = time.time() + t
    while time.time() < end:
        if cond(svc.state()): return svc.state()
        time.sleep(.01)
    raise AssertionError(svc.state())


def connect(svc, answers=('123456',)):
    svc.handle({'action': 'connect', 'changes': {'username': 'matt', 'allocation': 'def-x_gpu'}})
    st = wait(svc, lambda s: s['prompt'])
    assert st['connection'] == 'connecting'
    svc.handle({'action': 'answer', 'answers': list(answers)})
    return wait(svc, lambda s: s['connection'] == 'connected')


def test_connect_prompt_flow_and_allocations(tmp_path):
    svc = make(tmp_path); st = connect(svc)
    assert st['prompt'] is None and st['destination'] == 'matt@nibi.alliancecan.ca'
    wait(svc, lambda s: s['allocationsLoaded'])
    assert svc.state()['allocationChoices'] == ['def-x_gpu', 'rrg-y_gpu']


def test_answers_are_never_stored_or_returned(tmp_path):
    svc = make(tmp_path); connect(svc, ('SECRET-DUO-CODE',))
    dump = json.dumps(svc.state()) + (tmp_path / 'compute-canada.json').read_text()
    assert 'SECRET-DUO-CODE' not in dump
    assert 'SECRET-DUO-CODE' not in repr(svc.__dict__.get('answer'))


def test_cancel_during_prompt(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'connect', 'changes': {'username': 'matt'}})
    wait(svc, lambda s: s['prompt'])
    svc.handle({'action': 'cancelConnect'})
    st = wait(svc, lambda s: s['prompt'] is None)
    assert st['connection'] == 'disconnected'


def test_submit_status_cancel_log_and_persistence(tmp_path):
    svc = make(tmp_path); connect(svc)
    st = svc.handle({'action': 'submit'})
    assert [j['id'] for j in st['jobs']] == ['123456'] and st['jobs'][0]['state'] == 'PENDING'
    with pytest.raises(ClusterError, match='not ready'): svc.handle({'action': 'log', 'jobId': '123456'})
    FakeSSH.sched = '123456|RUNNING|g13\n'
    assert svc.handle({'action': 'refresh'})['jobs'][0]['state'] == 'RUNNING'
    svc.handle({'action': 'cancelJob', 'jobId': '123456'})
    assert svc.state()['jobs'][0]['state'] == 'CANCELLING'
    FakeSSH.sched = '123456|COMPLETED|0:0\n'
    st = svc.handle({'action': 'log', 'jobId': '123456'})
    assert st['log'] == 'diag ok\n' and st['jobs'][0]['finished']
    svc.disconnect()
    again = make(tmp_path)  # a restarted app still lists the job, but cannot manage it until reconnected
    j = again.state()['jobs'][0]
    assert j['id'] == '123456' and not j['currentAccount']
    with pytest.raises(ClusterError): again.handle({'action': 'cancelJob', 'jobId': '123456'})


def test_unknown_job_and_injection_rejected(tmp_path):
    svc = make(tmp_path); connect(svc)
    for bad in ('999', '1; rm -rf ~', '../x'):
        with pytest.raises((ClusterError, ValueError)): svc.handle({'action': 'cancelJob', 'jobId': bad})
    assert not any('rm -rf' in c for c in FakeSSH.commands)


def test_settings_validation(tmp_path):
    svc = make(tmp_path)
    for bad in ({'username': 'Bad User'}, {'allocation': 'x;y'}, {'clusterID': 'other', 'customHost': 'evil.example'}, {'hack': 'x'}, {'username': 5}):
        with pytest.raises(ClusterError): svc.handle({'action': 'save', 'changes': bad})
    svc.handle({'action': 'save', 'changes': {'username': 'matt', 'keyPath': '~/.ssh/id_ed25519'}})
    assert json.loads((tmp_path / 'compute-canada.json').read_text())['username'] == 'matt'


def test_missing_key_file_and_failure_message(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'connect', 'changes': {'username': 'matt', 'keyPath': str(tmp_path / 'nokey')}})
    st = wait(svc, lambda s: s['connection'] == 'failed')
    assert 'not found' in st['failure']


def test_blank_key_uses_standard_key_and_never_falls_back(tmp_path, monkeypatch):
    home = tmp_path / 'home'; (home / '.ssh').mkdir(parents=True)
    monkeypatch.setattr('pathlib.Path.home', lambda: home)
    with pytest.raises(ClusterError, match='No SSH key found'): ClusterService._key_file('')
    (home / '.ssh' / 'id_rsa').write_text('x'); (home / '.ssh' / 'id_ed25519').write_text('y')
    assert ClusterService._key_file('').endswith('id_ed25519')
    assert ClusterService._key_file(str(home / '.ssh' / 'id_rsa')).endswith('id_rsa')


def test_connection_loss_is_reported(tmp_path):
    svc = make(tmp_path); connect(svc)
    svc.ssh.transport.alive = False
    with pytest.raises(ClusterError, match='reconnect'): svc.handle({'action': 'submit'})
    assert svc.state()['connection'] == 'disconnected'


def test_disconnect_closes_ssh_without_touching_jobs(tmp_path):
    svc = make(tmp_path); connect(svc); svc.handle({'action': 'submit'})
    ssh = svc.ssh
    st = svc.handle({'action': 'disconnect'})
    assert ssh.closed and st['connection'] == 'disconnected' and len(st['jobs']) == 1
    assert not any(c.startswith('scancel') for c in FakeSSH.commands)


def test_deployment_is_honestly_unavailable(tmp_path):
    st = make(tmp_path).state()
    assert all(not d['deployed'] and d['localProblem'] for d in st['deployments'])


def test_submit_requires_allocation(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'connect', 'changes': {'username': 'matt'}}); wait(svc, lambda s: s['prompt'])
    svc.handle({'action': 'answer', 'answers': ['1']}); wait(svc, lambda s: s['connection'] == 'connected')
    with pytest.raises(ClusterError, match='allocation'): svc.handle({'action': 'submit'})
