import json
import time
import pytest
from core.execution import remote_deploy as rd
from core.execution.cluster_service import ClusterService, ClusterError


def source(tmp_path, ckpt_size=1_200_000):
    root = tmp_path / 'rl'
    (root / 'model').mkdir(parents=True, exist_ok=True); (root / 'edm_inference').mkdir(exist_ok=True)
    (root / 'generate.py').write_text('print(1)'); (root / 'inference_progress.py').write_text('x=1')
    (root / 'model' / 'config.json').write_text(json.dumps({'experiment': {'checkpoint': 'w.npy'}}))
    (root / 'model' / 'conditioning.npz').write_bytes(b'c')
    (root / 'model' / 'w.npy').write_bytes(b'0' * ckpt_size)
    (root / 'edm_inference' / '__init__.py').write_text(''); (root / 'edm_inference' / 'egnn.py').write_text('y=2')
    return root


def test_manifest_requires_real_checkpoint_and_files(tmp_path):
    files = rd.manifest(source(tmp_path))
    assert 'model/w.npy' in files and 'edm_inference/egnn.py' in files and 'demo.ipynb' not in files
    with pytest.raises(rd.DeployError, match='too small'): rd.manifest(source(tmp_path / 'x', 134))
    with pytest.raises(rd.DeployError): rd.manifest(None)
    (tmp_path / 'rl' / 'generate.py').unlink()
    with pytest.raises(rd.DeployError, match='generate.py'): rd.manifest(tmp_path / 'rl')


def test_root_and_module_validation():
    assert rd.resolve_root('', '/home/u', '/scratch/u') == '/scratch/u/hulab'
    assert rd.resolve_root('proj/h', '/home/u', '/scratch/u') == '/home/u/proj/h'
    assert rd.resolve_root('/lustre/x/hulab/', '/home/u', '') == '/lustre/x/hulab'
    for bad in ('/a/../b', '/a b', '/a;rm -rf /', '/a/$(x)'):
        with pytest.raises(rd.DeployError): rd.resolve_root(bad, '/h', '/s')
    with pytest.raises(rd.DeployError): rd.resolve_root('', '/h', '')
    assert rd.parse_modules('') == ['StdEnv/2023', 'gcc', 'python/3.10', 'rdkit/2024.09.6']
    for bad in ('python; rm -rf /', '$(x)', 'a ' * 9):
        with pytest.raises(rd.DeployError): rd.parse_modules(bad)


def test_script_contains_only_validated_values_and_checks():
    s = rd.deploy_script('/scratch/u/hulab/models/rl-diffusion', ['StdEnv/2023', 'python/3.10'], {'generate.py': 'ab' * 32})
    assert 'module load StdEnv/2023 python/3.10' in s and 'pip install --no-index torch numpy tqdm' in s
    assert '--device cuda' in s and 'rm -f .hulab-deployed.json' in s and 'HULAB_DEPLOY_OK' in s
    with pytest.raises(rd.DeployError): rd.deploy_script('/a;b', ['x'], {})


def test_marker_verification():
    exp = {'a': '1'}
    good = {'files': exp, 'cuda': True, 'smoke': {'valid': 2}, 'job': '7', 'gpu': 'H100', 'torch': '2.6'}
    assert rd.verify_marker(json.dumps(good), exp, '7')[0]
    for bad in ({**good, 'files': {'a': '2'}}, {**good, 'cuda': False}, {**good, 'smoke': {'valid': 0}}, {**good, 'job': '8'}):
        assert not rd.verify_marker(json.dumps(bad), exp, '7')[0]
    assert not rd.verify_marker('', exp)[0]


class FakeTransport:
    alive = True
    def is_active(self): return self.alive
    def is_authenticated(self): return self.alive


class FakeSSH:
    log = []; sched = ''; marker = ''; uploads = []
    def __init__(self, profile, known_hosts, key, prompt_handler=None):
        self.transport = FakeTransport(); prompt_handler('d', '', [('code', False)])
    def run(self, cmd):
        FakeSSH.log.append(cmd)
        if cmd.startswith('hostname'): return 'login\nmatt\n'
        if cmd.startswith('printf'): return '/home/matt\n/scratch/matt\n'
        if 'sacctmgr' in cmd: return 'rrg-x_gpu\n'
        if cmd.startswith('sbatch') or 'sbatch' in cmd.split()[0:1]: return '555\n'
        if 'squeue' in cmd: return FakeSSH.sched
        if cmd.startswith('cat --'): return FakeSSH.marker
        if cmd.startswith('tail'): return 'deploy log text'
        return ''
    def upload(self, local, remote): FakeSSH.uploads.append(remote)
    def upload_bytes(self, data, remote): FakeSSH.uploads.append(remote); FakeSSH.script = data.decode()
    def close(self): pass


def svc(tmp_path, src=True):
    FakeSSH.log, FakeSSH.sched, FakeSSH.marker, FakeSSH.uploads = [], '', '', []
    src_dir = source(tmp_path) if src else None
    s = ClusterService(tmp_path / 'st', ssh_factory=FakeSSH, known_hosts=tmp_path / 'kh', prompt_timeout=5,
                       sources={'rl-diffusion': src_dir})
    s.handle({'action': 'connect', 'changes': {'username': 'matt', 'allocation': 'rrg-x_gpu'}})
    for _ in range(300):
        if s.state()['prompt']: break
        time.sleep(.01)
    s.handle({'action': 'answer', 'answers': ['1']})
    for _ in range(300):
        if s.state()['connection'] == 'connected' and s.remote_env: break
        time.sleep(.01)
    return s


def wait_idle(s):
    for _ in range(500):
        if not s.state()['busy']: return s.state()
        time.sleep(.01)
    raise AssertionError('still busy')


def model(st, mid='rl-diffusion'): return next(d for d in st['deployments'] if d['id'] == mid)


def test_deploy_uploads_submits_and_is_not_deployed_until_proof(tmp_path):
    s = svc(tmp_path)
    assert model(s.state())['folder'] == '/scratch/matt/hulab/models/rl-diffusion'
    s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'}); st = wait_idle(s)
    m = model(st)
    assert not m['deployed'] and m['present'] and st['deployProgress']['model'] == 'rl-diffusion'
    assert any(u.endswith('/model/w.npy') for u in FakeSSH.uploads) and any(u.endswith('/deploy.sh') for u in FakeSSH.uploads)
    assert not any(u.endswith('demo.ipynb') for u in FakeSSH.uploads)
    sb = next(c for c in FakeSSH.log if 'sbatch' in c)
    assert '--account=rrg-x_gpu' in sb and '--gpus=h100:1' in sb and '--time=00:30:00' in sb
    assert [j['summary'] for j in st['jobs']] == ['Deploy RL-Diffusion']
    # job completed but marker missing -> failed, never deployed
    FakeSSH.sched = '555|COMPLETED|0:0\n'
    st = s.handle({'action': 'refreshDeployments'}); assert not model(st)['deployed'] and 'marker' in model(st)['detail']


def test_deployed_only_when_marker_matches_local_checksums(tmp_path):
    s = svc(tmp_path); s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'}); wait_idle(s)
    exp = rd.hashes(rd.manifest(source(tmp_path)))
    FakeSSH.marker = json.dumps({'files': exp, 'cuda': True, 'smoke': {'valid': 2}, 'job': '555', 'gpu': 'NVIDIA H100', 'torch': '2.6.0', 'rdkit': 'x', 'finished': '2026-12-15T00:00:00+00:00'})
    FakeSSH.sched = '555|COMPLETED|0:0\n'
    st = s.handle({'action': 'refreshDeployments'}); m = model(st)
    assert m['deployed'] and 'H100' in m['detail'] and st['deployProgress'] is None
    s2 = ClusterService(tmp_path / 'st', ssh_factory=FakeSSH, known_hosts=tmp_path / 'kh')  # survives restart
    s2.handle({'action': 'save', 'changes': {'username': 'matt'}})
    assert model(s2.state())['deployed']


def test_failed_job_and_tampered_marker_are_not_deployed(tmp_path):
    s = svc(tmp_path); s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'}); wait_idle(s)
    FakeSSH.sched = '555|FAILED|1:0\n'
    st = s.handle({'action': 'refreshDeployments'}); assert not model(st)['deployed'] and 'FAILED' in model(st)['detail']
    s.handle({'action': 'log', 'jobId': '555'}); assert s.state()['log'] == 'deploy log text'


def test_checksum_mismatch_blocks_deployed(tmp_path):
    s = svc(tmp_path); s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'}); wait_idle(s)
    FakeSSH.marker = json.dumps({'files': {'generate.py': '0' * 64}, 'cuda': True, 'smoke': {'valid': 2}, 'job': '555'})
    FakeSSH.sched = '555|COMPLETED|0:0\n'
    assert not model(s.handle({'action': 'refreshDeployments'}))['deployed']


def test_mac_amp_is_refused_with_reason(tmp_path):
    s = svc(tmp_path)
    assert 'OpenAI' in model(s.state(), 'mac-amp')['localProblem']
    with pytest.raises(ClusterError, match='OpenAI'): s.handle({'action': 'deploy', 'modelId': 'mac-amp'})


def test_deploy_preconditions(tmp_path):
    s = svc(tmp_path, src=False)
    with pytest.raises(ClusterError, match='source folder'): s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'})
    s = svc(tmp_path)
    s.handle({'action': 'save', 'changes': {'modules': 'python; rm -rf /'}})
    with pytest.raises(ClusterError, match='Modules'): s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'})
    with pytest.raises(ClusterError): s.handle({'action': 'deploy', 'modelId': '../etc'})


def test_no_duplicate_deployment_while_active_and_delete_is_scoped(tmp_path):
    s = svc(tmp_path); s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'}); wait_idle(s)
    with pytest.raises(ClusterError, match='in progress'): s.handle({'action': 'deploy', 'modelId': 'rl-diffusion'})
    with pytest.raises(ClusterError): s.handle({'action': 'deleteDeployment', 'modelId': 'rl-diffusion'})
    FakeSSH.sched = '555|CANCELLED|0:0\n'; s.handle({'action': 'refreshDeployments'})
    st = s.handle({'action': 'deleteDeployment', 'modelId': 'rl-diffusion'})
    rm = [c for c in FakeSSH.log if c.startswith('rm -rf')]
    assert rm == ['rm -rf -- /scratch/matt/hulab/models/rl-diffusion'] and not model(st)['present']
