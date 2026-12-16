"""Chat routing to Compute Canada (Nibi): selector, confirmation, submit, poll, download, verification.

The SSH session is a fake that behaves like the cluster's shell for the few commands the runner uses, and the
language model is replaced by a fixed interpretation. These tests prove the application wiring and the
verification rules. They are NOT evidence that a job runs on Nibi; only a live run is.
"""
import base64
import hashlib
import json
import os
import re
import shlex
import shutil
import subprocess
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import owner_research
import owner_workbench as owner
from core.execution import cluster_runs as cr
from core.execution import remote_deploy as rd
from core.execution.cluster_service import ClusterService
from core.native_execution import NativeExecutionBridge, NativeSettings
from owner_research import ResearchRuntime

ORIGIN = 'http://127.0.0.1:4174'
HEADERS = {'Origin': ORIGIN}
PASSWORD = 'research-test-password-1'
BASE = '/api/hulab/owner-chats'
CID = 'chat-research-a1'
RL_AGENT = {'agent_id': 'rl-diffusion-sampling', 'agent_name': 'RL-Diffusion Agent'}
MAC_AGENT = {'agent_id': 'mac-amp-peptides', 'agent_name': 'MAC-AMP Agent'}
ROOT = '/scratch/alice/hulab'
MDIR = ROOT + '/models/rl-diffusion'
JOB = '4242'


def request_dict(n=2, qed=0.9):
    return {'schema_version': '1.0', 'algorithm_id': 'rl_diffusion', 'operation': 'sample',
            'parameters': {'n_samples': n, 'requested_objectives': {'qed': {'operator': '=', 'value': qed, 'upper_value': None, 'unit': None}}},
            'inputs': {'model_ref': 'local-package:rl_diffusion'}, 'unresolved': []}


class Transport:
    def is_active(self): return True
    def is_authenticated(self): return True


class FakeSSH:
    """Just enough of Nibi's shell: files, sbatch/sacct/scancel, cat, base64, tail."""

    def __init__(self, expected_marker):
        self.transport = Transport()
        self.files = {MDIR + '/' + rd.MARKER: json.dumps(expected_marker)}
        self.commands, self.states, self.tamper, self.log = [], ['PENDING', 'RUNNING', 'COMPLETED'], None, ''
        self.lock = threading.Lock()
        self.session, self.exit_code = False, None

    def upload_bytes(self, data, remote):
        self.files[remote] = data.decode()

    def upload(self, path, remote):
        raise AssertionError('runs must not upload model files')

    def _materialise(self):
        script = next(v for k, v in self.files.items() if k.endswith('/run.sh'))
        jdir = next(k for k in self.files if k.endswith('/run.sh'))[:-len('/run.sh')]
        n = int(re.search(r'--num-molecules (\d+)', script).group(1))
        run_id = re.search(r'HULAB_RUN_ID="([^"]+)"', script).group(1)
        records = [{'index': i, 'valid': True, 'smiles': 'CCO', 'condition': {'qed': 0.9, 'sas': 2.8, 'affinity': -7.1}} for i in range(n)]
        out = {'samples.json': json.dumps({'num_generated': n, 'num_valid': n, 'rdkit_validity_percent': 100.0, 'seed': 7, 'device': 'cuda:0',
                                           'condition_overrides': {'qed': 0.9}, 'diffusion_steps': 1000, 'checkpoint': 'ckpt.npy',
                                           'historical_rl_validity_percent': 99.22, 'validity_definition': 'RDKit sanitization only',
                                           'records': records}),
               'samples.xyz': 'x', 'molecules.smi': 'CCO\n', 'molecules.sdf': 'x'}
        manifest = {'run_id': run_id, 'job': JOB, 'gpu': 'NVIDIA H100 80GB HBM3', 'torch': '2.4.0', 'files': {}}
        for name, text in out.items():
            self.files[f'{jdir}/out/{name}'] = text
            manifest['files'][name] = {'sha256': hashlib.sha256(text.encode()).hexdigest(), 'size': len(text.encode())}
            if self.tamper == name:
                self.files[f'{jdir}/out/{name}'] = text + ' tampered'
        self.files[jdir + '/result.json'] = json.dumps(manifest)

    def run(self, cmd):
        with self.lock:
            self.commands.append(cmd)
            if cmd.startswith('cat -- '):
                path = shlex.split(cmd)[2]
                if path.endswith('/exit_code'):
                    if self.exit_code is None:
                        raise RuntimeError('No such file')
                    return self.exit_code
                if path not in self.files:
                    raise RuntimeError('No such file')
                return self.files[path]
            if cmd.startswith('base64 -w0 -- '):
                return base64.b64encode(self.files[shlex.split(cmd)[3]].encode()).decode()
            if cmd.startswith('tail -c'):
                return self.log
            if cmd.startswith('sbatch'):
                self.session = True
                return JOB
            if cmd.startswith('squeue -h -u'):
                return f'{JOB}|RUNNING|2:59:00\n' if self.session else ''
            if cmd.startswith('sacct'):
                state = self.states.pop(0) if len(self.states) > 1 else self.states[0]
                if state == 'COMPLETED' and not any(k.endswith('/result.json') for k in self.files):
                    self._materialise()
                # the session job stays up; a finished request is reported by its exit code
                if state in ('COMPLETED', 'FAILED'):
                    self.exit_code = '0' if state == 'COMPLETED' else '1'
                    state = 'RUNNING'
                return state + '\n'
            return ''

    def issued(self, prefix):
        return [c for c in self.commands if c.startswith(prefix)]


class LocalRunner:
    """Stands in for local generate.py so the local path can be checked for regressions."""
    def __init__(self): self.calls = 0

    def __call__(self, cmd, cwd, env, timeout):
        self.calls += 1
        out = Path(cmd[cmd.index('--output-dir') + 1]); n = int(cmd[cmd.index('--num-molecules') + 1]); out.mkdir(parents=True)
        records = [{'index': i, 'valid': True, 'smiles': 'CCO', 'condition': {'qed': 0.9}} for i in range(n)]
        (out / 'samples.json').write_text(json.dumps({'num_generated': n, 'num_valid': n, 'rdkit_validity_percent': 100.0, 'seed': 7, 'device': 'cuda:0',
                                                      'diffusion_steps': 1, 'checkpoint': 'ckpt.npy', 'validity_definition': 'x', 'records': records}))
        for name in ('samples.xyz', 'molecules.smi', 'molecules.sdf'):
            (out / name).write_text('x')
        return 0, 'ok', ''


class FakeProvider:
    mode = 'offline_fixture'


class World:
    pass


@pytest.fixture
def world(tmp_path, monkeypatch):
    w = World()
    pkg = tmp_path / 'pkg'
    (pkg / 'model').mkdir(parents=True); (pkg / 'edm_inference').mkdir()
    (pkg / 'generate.py').write_text('# generate'); (pkg / 'inference_progress.py').write_text('# progress')
    (pkg / 'edm_inference' / 'net.py').write_text('# net')
    (pkg / 'model' / 'config.json').write_text(json.dumps({'experiment': {'checkpoint': 'ckpt.npy'}}))
    (pkg / 'model' / 'conditioning.npz').write_bytes(b'0'); (pkg / 'model' / 'ckpt.npy').write_bytes(b'w' * 1_100_000)
    expected = rd.hashes(rd.manifest(pkg))
    marker = {'model': 'rl-diffusion', 'job': '1', 'files': expected, 'cuda': True, 'gpu': 'NVIDIA H100', 'torch': '2.4', 'rdkit': '2024',
              'smoke': {'generated': 2, 'valid': 2, 'device': 'cuda'}}
    w.ssh = FakeSSH(marker)
    w.svc = ClusterService(tmp_path / 'cc', sources={'rl-diffusion': pkg})
    w.svc.settings.update(username='alice', allocation='def-x')
    w.svc.ssh, w.svc.connection, w.svc.connected_user, w.svc.remote_env = w.ssh, 'connected', 'alice', ('/home/alice', '/scratch/alice')
    w.svc._set_dep('rl-diffusion', 'DEPLOYED', 'Verified', job='1', deployed_at='2026-01-01T00:00:00+00:00')
    w.local = LocalRunner()
    w.interpreted = []
    monkeypatch.setattr(owner_research, 'interpret_user_prompt', lambda text, specs, **k: (w.interpreted.append(text), request_dict())[1])
    w.bridge = NativeExecutionBridge(NativeSettings(runs_dir=tmp_path / 'runs', db_path=tmp_path / 'native.sqlite3', rl_package_dir=pkg,
                                                    runner=w.local, lock_path=tmp_path / 'runs' / '.lock', cluster_poll_interval=0.01),
                                     cluster_runner=cr.ClusterRunner(w.svc))
    w.state, w.dist, w.tmp, w.pkg = tmp_path / 'state.sqlite3', tmp_path / 'dist', tmp_path, pkg
    w.dist.mkdir(); (w.dist / 'index.html').write_text('x')
    owner.provision(w.state, 'owner@example.invalid', 'Owner', PASSWORD)
    w.runtime = ResearchRuntime(w.bridge, FakeProvider(), lambda: owner.connect(w.state))
    w.client = TestClient(owner.make_app(w.state, w.dist, tmp_path, runtime=w.runtime), base_url=ORIGIN)
    assert w.client.post('/api/auth/sign-in/email', headers=HEADERS, json={'email': 'owner@example.invalid', 'password': PASSWORD}).status_code == 200
    return w


def draft(w, agent=RL_AGENT, cid=CID):
    r = w.client.put(f'{BASE}/{cid}/agent', headers=HEADERS, json={**agent, 'revision': 0}); assert r.status_code == 200
    return r.json()


def select(w, execution='compute_canada', cid=CID):
    return w.client.put(f'{BASE}/{cid}/execution', headers=HEADERS, json={'execution': execution})


def turn(w, revision, text='Generate 2 molecules with QED 0.9', rid='req-00000001', cid=CID):
    return w.client.post(f'{BASE}/{cid}/turn', headers=HEADERS, json={'text': text, 'language': 'en', 'revision': revision, 'request_id': rid})


def chat(w, cid=CID):
    return next(c for c in w.client.get(BASE).json()['chats'] if c['id'] == cid)


def confirm(w, c, digest=None, cid=CID):
    return w.client.post(f"{BASE}/{cid}/turns/{c['pendingPlan']['turnId']}/confirm", headers=HEADERS, json={'digest': digest or c['pendingPlan']['digest']})


def wait_idle(w, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        c = chat(w)
        if not c.get('runActive'):
            return c
        time.sleep(0.05)
    raise AssertionError('run did not finish')


def waiting_plan(w, **kw):
    c = draft(w); assert select(w).status_code == 200
    t = turn(w, 1, **kw); assert t.status_code == 200, t.text
    c = chat(w); assert c['pendingPlan']; return c


def last(c): return c['messages'][-1]['content']


# ---- selector ----------------------------------------------------------------------------------
def test_selector_persists_and_is_limited_to_rl_diffusion(world):
    draft(world)
    assert chat(world)['execution'] == 'local'
    r = select(world); assert r.status_code == 200 and r.json()['execution'] == 'compute_canada'
    assert chat(world)['execution'] == 'compute_canada'
    assert select(world, 'somewhere-else').status_code == 400
    draft(world, MAC_AGENT, 'chat-research-b2')
    r = select(world, cid='chat-research-b2'); assert r.status_code == 400 and 'RL-Diffusion' in r.json()['error']
    assert chat(world, 'chat-research-b2')['execution'] == 'local'
    world.client.cookies.clear()
    assert select(world).status_code == 401


def test_status_reports_cluster_readiness(world):
    s = world.client.get('/api/hulab/owner-status').json()['compute_canada']
    assert s['available'] and s['ready'] and s['algorithms'] == ['rl_diffusion']
    world.svc.connection = 'disconnected'
    s = world.client.get('/api/hulab/owner-status').json()['compute_canada']
    assert not s['ready'] and 'not connected' in s['reason']


# ---- not ready: nothing runs, nothing falls back ----------------------------------------------------
@pytest.mark.parametrize('break_it,fragment', [
    (lambda w: setattr(w.svc, 'connection', 'disconnected'), 'not connected'),
    (lambda w: w.svc.settings.update(allocation=''), 'No allocation'),
    (lambda w: w.svc.db.execute('DELETE FROM cluster_deployments') or w.svc.db.commit(), 'not deployed'),
])
def test_not_ready_says_what_to_do_and_starts_nothing(world, break_it, fragment):
    c = draft(world); select(world); break_it(world)
    r = turn(world, 1); assert r.status_code == 200
    c = chat(world)
    assert 'No run was started' in last(c) and fragment in last(c) and 'nothing fell back' in last(c)
    assert not c.get('runActive') and not c.get('pendingPlan')
    assert world.interpreted == [] and world.local.calls == 0 and world.ssh.issued('sbatch') == []


# ---- confirmation ---------------------------------------------------------------------------------
def test_plan_waits_for_confirmation_and_blocks_other_actions(world):
    c = waiting_plan(world)
    assert 'waiting for your confirmation' in last(c) and 'def-x' in last(c) and 'Nibi' in last(c)
    assert not c.get('runActive') and world.ssh.issued('sbatch') == [] and world.local.calls == 0
    assert turn(world, c['revision'], rid='req-00000002').status_code == 409
    assert select(world, 'local').status_code == 409
    assert world.client.request('DELETE', f'{BASE}/{CID}', headers=HEADERS, json={'revision': chat(world)['revision']}).status_code == 200  # a waiting plan does not block deleting the chat


def test_confirm_submits_downloads_verifies_and_reports_source(world):
    c = waiting = waiting_plan(world)
    r = confirm(world, c); assert r.status_code == 200 and r.json().get('runActive')
    c = wait_idle(world)
    reply = last(c)
    assert 'run complete on Compute Canada (Nibi)' in reply and 'Slurm job 4242' in reply and 'NVIDIA H100' in reply
    assert 'SHA-256 computed on the node' in reply and 'queue + run' in reply and '| 0 | CCO |' in reply
    assert world.local.calls == 0 and not c.get('pendingPlan')
    sb = world.ssh.issued('sbatch')[0]
    assert '--account=def-x' in sb and '--gpus=nvidia_h100_80gb_hbm3_1g.10gb:1' in sb and '/jobs/rl-diffusion/' in sb
    script = next(v for k, v in world.ssh.files.items() if k.endswith('/run.sh'))
    assert '--qed 0.9' in script and '--device cuda' in script and 'module load StdEnv/2023 gcc python/3.10 rdkit/2024.09.6' in script
    out = next((world.tmp / 'runs' / 'rl_diffusion').iterdir()); assert (out / 'samples.json').is_file() and not list(out.parent.glob('*.part'))
    run = world.bridge.store.list_runs()[0]
    assert run['state'] == 'COMPLETE_VERIFIED' and run['provenance']['execution'] == 'compute_canada' and run['provenance']['cluster']['slurm_job'] == JOB
    job = next(j for j in world.svc.state()['jobs'] if j['id'] == JOB)
    assert job['summary'] == 'RL-Diffusion session' and job['state'] == 'RUNNING'  # the session stays up
    assert confirm(world, waiting).status_code == 409  # a finished turn cannot be confirmed again


def test_wrong_digest_is_refused_and_plan_keeps_waiting(world):
    c = waiting_plan(world)
    assert confirm(world, c, digest='0' * 64).status_code == 409
    assert chat(world)['pendingPlan'] and world.ssh.issued('sbatch') == []


def test_confirm_while_disconnected_keeps_plan_waiting(world):
    c = waiting_plan(world)
    world.svc.connection = 'disconnected'
    r = confirm(world, c); assert r.status_code == 400 and 'not connected' in r.json()['error']
    assert chat(world)['pendingPlan'] and world.ssh.issued('sbatch') == []
    world.svc.connection = 'connected'
    assert confirm(world, c).status_code == 200; wait_idle(world)
    assert 'run complete on Compute Canada' in last(chat(world))


def test_confirm_twice_submits_once(world):
    c = waiting_plan(world)
    assert confirm(world, c).status_code == 200
    assert confirm(world, c).status_code in (409,)
    wait_idle(world); assert len(world.ssh.issued('sbatch')) == 1


def test_cancel_plan_submits_nothing_and_frees_the_chat(world):
    c = waiting_plan(world)
    r = world.client.post(f"{BASE}/{CID}/turns/{c['pendingPlan']['turnId']}/decline", headers=HEADERS, json={}); assert r.status_code == 200
    c = chat(world)
    assert 'Cancelled' in last(c) and 'waiting for your confirmation' in last(c) and not c.get('pendingPlan')
    assert world.ssh.issued('sbatch') == [] and world.local.calls == 0
    assert turn(world, c['revision'], rid='req-00000002').status_code == 200 and chat(world)['pendingPlan']


# ---- failures are reported, never dressed up as results ----------------------------------------------------
def test_slurm_failure_is_reported_with_log_tail(world):
    world.ssh.states, world.ssh.log = ['PENDING', 'FAILED'], 'CUDA error: out of memory'
    c = waiting_plan(world); confirm(world, c); c = wait_idle(world)
    reply = last(c)
    assert 'did not complete' in reply and 'CLUSTER_JOB_FAILED' in reply and 'out of memory' in reply and '| 0 |' not in reply
    assert world.bridge.store.list_runs()[0]['state'] == 'FAILED'


def test_tampered_download_is_discarded(world):
    world.ssh.tamper = 'molecules.smi'
    c = waiting_plan(world); confirm(world, c); c = wait_idle(world)
    assert 'did not complete' in last(c) and 'does not match the checksum' in last(c)
    runs = world.tmp / 'runs' / 'rl_diffusion'
    assert not runs.exists() or not any(runs.iterdir())


def test_changed_deployment_is_refused_before_any_job(world):
    marker = json.loads(world.ssh.files[MDIR + '/' + rd.MARKER]); marker['files']['generate.py'] = '0' * 64
    world.ssh.files[MDIR + '/' + rd.MARKER] = json.dumps(marker)
    c = waiting_plan(world); confirm(world, c); c = wait_idle(world)
    assert 'did not complete' in last(c) and 'deployment is not usable' in last(c)
    assert world.ssh.issued('sbatch') == []


def test_waiting_limit_cancels_the_job(world):
    world.ssh.states = ['RUNNING']; world.bridge.settings = type(world.bridge.settings)(**{**world.bridge.settings.__dict__, 'cluster_timeout_seconds': 0.3})
    c = waiting_plan(world); confirm(world, c); c = wait_idle(world)
    assert 'CLUSTER_TIMEOUT' in last(c) and world.ssh.issued('scancel 4242')


def test_restart_leaves_an_honest_note_with_the_job_id(world):
    world.ssh.states = ['RUNNING']
    c = waiting_plan(world); confirm(world, c)
    end = time.time() + 5
    while time.time() < end and not world.ssh.issued('sacct'):
        time.sleep(0.02)
    ResearchRuntime(world.bridge, FakeProvider(), lambda: owner.connect(world.state)).reconcile()
    reply = last(chat(world))
    assert 'Slurm job 4242' in reply and 'cannot re-attach' in reply and 'APP_RESTARTED' in reply
    world.ssh.states = ['COMPLETED']; wait_idle(world)


# ---- where RL-Diffusion runs -----------------------------------------------------------------------------
def test_rl_diffusion_uses_cluster_even_when_local_was_chosen(world):
    draft(world)
    assert select(world, 'local').status_code == 200
    assert turn(world, 1).status_code == 200
    c = wait_idle(world)
    assert 'Compute Canada' in last(c) and c.get('pendingPlan')
    assert world.local.calls == 0 and world.ssh.issued('sbatch') == []


# ---- shared GPU session --------------------------------------------------------------------------------
def test_second_request_reuses_the_session(world):
    c = waiting_plan(world); confirm(world, c); c = wait_idle(world)
    world.ssh.states, world.ssh.exit_code = ['PENDING', 'COMPLETED'], None
    for k in [k for k in world.ssh.files if k.endswith(('/run.sh', '/result.json'))]:
        del world.ssh.files[k]
    assert turn(world, c['revision'], rid='req-00000002').status_code == 200
    assert confirm(world, chat(world)).status_code == 200
    assert 'run complete on Compute Canada' in last(wait_idle(world))
    assert len(world.ssh.issued('sbatch')) == 1


def test_session_that_ends_without_running_is_a_failure(world):
    world.ssh.states = ['PENDING', 'TIMEOUT']
    c = waiting_plan(world); confirm(world, c)
    assert 'CLUSTER_JOB_TIMEOUT' in last(wait_idle(world))


@pytest.mark.skipif(shutil.which('bash') is None or os.name == 'nt', reason='needs a Unix bash')
def test_session_script_runs_queued_requests_then_exits(tmp_path):
    jobs = tmp_path / 'jobs'
    for run_id, body in (('aaaaaaaa-1', 'echo hello'), ('bbbbbbbb-2', 'exit 3')):
        (jobs / run_id).mkdir(parents=True); (jobs / run_id / 'run.sh').write_text(body + '\n')
        (jobs / '.queue').mkdir(exist_ok=True); (jobs / '.queue' / run_id).write_text('queued\n')
    script = jobs / 'session.sh'; script.write_text(cr.session_script(str(jobs), idle_seconds=1, poll_seconds=1))
    done = subprocess.run(['bash', str(script)], env={**os.environ, 'SLURM_JOB_ID': '7'}, capture_output=True, text=True, timeout=30)
    assert done.returncode == 0 and 'releasing the GPU' in done.stdout
    assert (jobs / 'aaaaaaaa-1' / 'exit_code').read_text().strip() == '0'
    assert (jobs / 'bbbbbbbb-2' / 'exit_code').read_text().strip() == '3'
    assert 'hello' in (jobs / 'aaaaaaaa-1' / 'run-7.out').read_text() and not list((jobs / '.queue').iterdir())


# ---- units ---------------------------------------------------------------------------------------------
def test_run_script_only_interpolates_validated_values():
    ok = dict(num_molecules=4, batch_size=2, num_atoms=20, conditions={'qed': 0.9, 'affinity': -7.5})
    s = cr.run_script(MDIR, ROOT + '/jobs/rl-diffusion/' + 'a' * 8 + '-1', ['StdEnv/2023', 'python/3.10'], 'a' * 8 + '-1', ok, 5)
    assert '--num-atoms 20' in s and '--affinity -7.5' in s and '--seed 5' in s and 'generate.py --num-molecules 4' in s
    for bad in (dict(ok, conditions={'qed; rm -rf ~': 1.0}), dict(ok, conditions={'qed': float('nan')}), dict(ok, num_molecules='4; id'),
                dict(ok, num_atoms=-1), dict(ok, batch_size=0)):
        with pytest.raises(cr.ClusterRunError):
            cr.run_script(MDIR, ROOT + '/j/x', ['StdEnv/2023'], 'a' * 8, bad, 5)
    with pytest.raises(cr.ClusterRunError): cr.run_script(MDIR + '; id', ROOT + '/j', ['m'], 'a' * 8, ok, 5)
    with pytest.raises(cr.ClusterRunError): cr.run_script(MDIR, ROOT + '/j', ['m; id'], 'a' * 8, ok, 5)
    with pytest.raises(cr.ClusterRunError): cr.run_script(MDIR, ROOT + '/j', ['m'], 'a; id', ok, 5)
    with pytest.raises(cr.ClusterRunError): cr.run_script(MDIR, ROOT + '/j', ['m'], 'a' * 8, ok, -1)


def test_slurm_state_parsing_and_job_id_validation(world):
    runner = cr.ClusterRunner(world.svc)
    world.ssh.states = ['CANCELLED by 1000']
    assert runner.state(JOB) == 'CANCELLED'
    with pytest.raises(cr.ClusterRunError): runner.state('1; reboot')


def test_time_limit_is_bounded():
    assert cr.time_limit(2, 2) == '00:35:00' and cr.time_limit(10_000, 1) == '03:00:00'


def test_connecting_starts_one_session_that_the_first_request_uses(world):
    world.svc._after_connect()
    world.svc._after_connect()
    assert len(world.ssh.issued('sbatch')) == 1 and 'GPU session job 4242' in world.svc.message
    c = waiting_plan(world); confirm(world, c)
    assert 'run complete on Compute Canada' in last(wait_idle(world))
    assert len(world.ssh.issued('sbatch')) == 1


def test_connecting_holds_no_gpu_without_a_deployment(world):
    world.svc.db.execute('DELETE FROM cluster_deployments')
    world.svc._after_connect()
    assert world.ssh.issued('sbatch') == []
