"""Authenticated research chat -> native bridge wiring.

The RL-Diffusion subprocess is replaced by an injected runner that writes the same four output
files generate.py writes. These tests prove the application wiring, verification and failure
handling. They are NOT scientific execution evidence; only a real GPU run is.
"""
import json
import subprocess
import threading
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import owner_workbench as owner
from core.native_execution import NativeExecutionBridge, NativeSettings
from core.native_mapping import map_rl_diffusion
from llm.interpreter import ExtractedIntent, NumericalGoal
from owner_research import ResearchRuntime

ORIGIN = 'http://127.0.0.1:4174'
HEADERS = {'Origin': ORIGIN}
PASSWORD = 'research-test-password-1'
BASE = '/api/hulab/owner-chats'
CID = 'chat-research-a1'
RL_AGENT = {'agent_id': 'rl-diffusion-sampling', 'agent_name': 'RL-Diffusion Agent'}


def intent(**kw):
    base = dict(algorithm_id='rl_diffusion', operation='sample', target_organism=None, n_samples=2,
                save_to_xyz=None, conditioning=None, qed_direction=None, sas_direction=None,
                affinity_direction=None)
    base.update(kw)
    return ExtractedIntent(**base)


class FakeProvider:
    mode = 'offline_fixture'

    def __init__(self, result=None, error=None):
        self.result, self.error, self.calls = result, error, []

    def extract(self, prompt, specs):
        self.calls.append((prompt, specs))
        if self.error:
            raise self.error
        return self.result or intent(numerical_goals=[NumericalGoal(metric='qed', operator='=', value=0.9, upper_value=None, unit=None)])


class FakeRunner:
    """Stands in for generate.py: writes its four output files, or fails on request."""

    def __init__(self, returncode=0, gate=None, raises=None, device='cuda:0'):
        self.returncode, self.gate, self.raises, self.device = returncode, gate, raises, device
        self.calls = []

    def __call__(self, cmd, cwd, env, timeout):
        self.calls.append({'cmd': cmd, 'env': dict(env)})
        if self.gate:
            assert self.gate.wait(10)
        if self.raises:
            raise self.raises
        if self.returncode:
            return self.returncode, '', 'CUDA error: out of memory'
        out = Path(cmd[cmd.index('--output-dir') + 1])
        n = int(cmd[cmd.index('--num-molecules') + 1])
        out.mkdir(parents=True)
        records = [{'index': i, 'valid': True, 'smiles': 'CCO', 'condition': {'qed': 0.9, 'sas': 2.8, 'affinity': -7.1}} for i in range(n)]
        (out / 'samples.json').write_text(json.dumps({
            'num_generated': n, 'num_valid': n, 'rdkit_validity_percent': 100.0, 'seed': 7, 'device': self.device,
            'condition_overrides': {'qed': 0.9}, 'diffusion_steps': 1000, 'checkpoint': 'ckpt.npy',
            'historical_rl_validity_percent': 99.22, 'validity_definition': 'RDKit sanitization only', 'records': records}))
        for name in ('samples.xyz', 'molecules.smi', 'molecules.sdf'):
            (out / name).write_text('x')
        return 0, 'ok', ''


@pytest.fixture
def env(tmp_path):
    pkg = tmp_path / 'pkg'
    (pkg / 'model').mkdir(parents=True)
    (pkg / 'generate.py').write_text('# fixture')
    (pkg / 'model' / 'config.json').write_text(json.dumps({'experiment': {'checkpoint': 'ckpt.npy'}}))
    (pkg / 'model' / 'conditioning.npz').write_bytes(b'0')
    (pkg / 'model' / 'ckpt.npy').write_bytes(b'weights')
    state = tmp_path / 'state.sqlite3'
    dist = tmp_path / 'dist'
    dist.mkdir()
    (dist / 'index.html').write_text('fixture')
    owner.provision(state, 'owner@example.invalid', 'Owner', PASSWORD)
    return tmp_path, pkg, state, dist


def build(env, provider=None, runner=None):
    tmp, pkg, state, dist = env
    runner = runner or FakeRunner()
    bridge = NativeExecutionBridge(NativeSettings(runs_dir=tmp / 'runs', db_path=tmp / 'native.sqlite3',
                                                  rl_package_dir=pkg, runner=runner, lock_path=tmp / 'runs' / '.lock'))
    runtime = ResearchRuntime(bridge, provider or FakeProvider(), lambda: owner.connect(state))
    return runtime, runner, owner.make_app(state, dist, tmp, runtime=runtime)


def login(client):
    r = client.post('/api/auth/sign-in/email', headers=HEADERS, json={'email': 'owner@example.invalid', 'password': PASSWORD})
    assert r.status_code == 200


def draft(client, agent=RL_AGENT, cid=CID):
    r = client.put(f'{BASE}/{cid}/agent', headers=HEADERS, json={**agent, 'revision': 0})
    assert r.status_code == 200
    return r.json()


def turn(client, text='Generate 2 molecules with QED 0.9', revision=1, request_id='req-00000001', cid=CID):
    return client.post(f'{BASE}/{cid}/turn', headers=HEADERS, json={'text': text, 'language': 'en', 'revision': revision, 'request_id': request_id})


def wait_idle(client, cid=CID, timeout=10):
    end = time.time() + timeout
    while time.time() < end:
        chat = next(c for c in client.get(BASE).json()['chats'] if c['id'] == cid)
        if not chat.get('runActive'):
            return chat
        time.sleep(0.05)
    raise AssertionError('run did not finish')


def test_status_reports_real_readiness(env):
    runtime, _, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        status = client.get('/api/hulab/owner-status').json()
        assert status['chat_available'] is True and status['native_execution'] is True
        assert status['algorithms']['rl_diffusion']['ready'] is True
        assert status['algorithms']['mac_amp']['ready'] is False


def test_status_not_available_when_package_missing(env):
    tmp, pkg, state, dist = env
    (pkg / 'model' / 'ckpt.npy').unlink()
    runtime, _, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        status = client.get('/api/hulab/owner-status').json()
        assert status['chat_available'] is False
        assert 'ckpt.npy' in status['algorithms']['rl_diffusion']['reason']


def test_verified_run_end_to_end(env):
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        r = turn(client)
        assert r.status_code == 200
        chat = wait_idle(client)
        reply = chat['messages'][-1]['content']
        assert 'Output files verified' in reply and 'cuda:0' in reply and 'CCO' in reply and 'SHA-256' in reply
        assert 'not measured properties' in reply and 'docked, synthesised' in reply
        assert len(runner.calls) == 1
        cmd = runner.calls[0]['cmd']
        assert cmd[cmd.index('--device') + 1] == 'cuda:0' and '--qed' in cmd
        runs = runtime.bridge.store.list_runs()
        assert len(runs) == 1 and runs[0]['state'] == 'COMPLETE_VERIFIED'
        with runtime.bridge.store._conn as db:
            link = db.execute('SELECT conversation_id,turn_id FROM native_run_links').fetchone()
        assert link[0] == CID
        with owner.connect(env[2]) as db:
            row = db.execute('SELECT state,run_id FROM research_turns').fetchone()
        assert row[0] == 'complete' and row[1] == runs[0]['run_id']


def test_request_id_is_idempotent(env):
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        assert turn(client).status_code == 200
        wait_idle(client)
        again = turn(client)
        assert again.status_code == 200 and len(again.json()['messages']) == 2
        assert len(runner.calls) == 1 and len(runtime.provider.calls) == 1


def test_missing_information_never_runs(env):
    provider = FakeProvider(intent(n_samples=None, ambiguities=['How many molecules?']))
    runtime, runner, app = build(env, provider)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        r = turn(client, 'make some molecules')
        assert r.status_code == 200
        reply = r.json()['messages'][-1]['content']
        assert 'No run was started' in reply and 'How many molecules?' in reply
        assert runner.calls == [] and not r.json().get('runActive')


def test_threshold_objective_is_blocked_not_guessed(env):
    goal = NumericalGoal(metric='qed', operator='>=', value=0.9, upper_value=None, unit=None)
    runtime, runner, app = build(env, FakeProvider(intent(numerical_goals=[goal])))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        reply = turn(client, 'molecules with QED at least 0.9').json()['messages'][-1]['content']
        assert 'No run was started' in reply and 'operator' in reply
        assert runner.calls == []


def test_subprocess_failure_is_reported_as_failure(env):
    runtime, runner, app = build(env, runner=FakeRunner(returncode=1))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        turn(client)
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'did not complete' in reply and 'No results were produced' in reply and 'out of memory' in reply
        assert 'Output files verified' not in reply
        assert runtime.bridge.store.list_runs()[0]['state'] == 'FAILED'


def test_cpu_output_is_rejected(env):
    runtime, runner, app = build(env, runner=FakeRunner(device='cpu'))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        turn(client)
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'did not complete' in reply and 'CUDA' in reply
        assert runtime.bridge.store.list_runs()[0]['error_code'] == 'RESULT_VERIFICATION_FAILED'


def test_timeout_leaves_failed_run_not_stranded(env):
    runner = FakeRunner(raises=subprocess.TimeoutExpired('generate.py', 1))
    runtime, _, app = build(env, runner=runner)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        turn(client)
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'did not complete' in reply
        run = runtime.bridge.store.list_runs()[0]
        assert run['state'] == 'FAILED' and run['error_code'] == 'NATIVE_SUBMIT_FAILED'


def test_provider_credentials_are_not_passed_to_subprocess(env, monkeypatch):
    monkeypatch.setenv('OPENAI_API_KEY', 'sk-test-secret')
    monkeypatch.setenv('SOME_SERVICE_TOKEN', 'secret-token')
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        turn(client)
        wait_idle(client)
        passed = runner.calls[0]['env']
        assert 'OPENAI_API_KEY' not in passed and 'SOME_SERVICE_TOKEN' not in passed


def test_second_request_and_delete_blocked_while_running(env):
    gate = threading.Event()
    runtime, runner, app = build(env, runner=FakeRunner(gate=gate))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
        first = turn(client)
        assert first.status_code == 200 and first.json()['runActive'] is True
        busy = turn(client, revision=first.json()['revision'], request_id='req-00000002')
        assert busy.status_code == 409 and busy.json()['code'] == 'run_in_progress'
        gone = client.request('DELETE', f'{BASE}/{CID}', headers=HEADERS, json={'revision': first.json()['revision']})
        assert gone.status_code == 409
        gate.set()
        wait_idle(client)
        assert len(client.get(BASE).json()['chats']) == 1


def test_non_rl_agent_cannot_run(env):
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, {'agent_id': 'screening-triage', 'agent_name': 'Screening triage agent'})
        r = turn(client)
        assert r.status_code == 400 and 'not connected' in r.json()['error']
        assert runner.calls == [] and client.get(BASE).json()['chats'][0]['messages'] == []


def test_provider_failure_records_nothing(env):
    runtime, runner, app = build(env, FakeProvider(error=RuntimeError('OpenAI interpretation failed. Check API access, model and billing.')))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        before = draft(client)
        r = turn(client)
        assert r.status_code == 503 and r.json()['code'] == 'interpretation_failed'
        after = client.get(BASE).json()['chats'][0]
        assert after['messages'] == [] and after['revision'] == before['revision']


def test_turn_validation_and_auth(env):
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        assert turn(client).status_code == 401
        login(client)
        draft(client)
        url = f'{BASE}/{CID}/turn'
        assert client.post(url, headers=HEADERS, json={'text': 'x'}).status_code == 400
        assert client.post(url, headers=HEADERS, json={'text': 'x', 'revision': 1, 'request_id': 'req-00000009', 'extra': 1}).status_code == 400
        assert turn(client, text='   ', request_id='req-0000000a').status_code == 400
        assert turn(client, revision=99, request_id='req-0000000b').status_code == 409
        assert turn(client, cid='chat-missing-zz', request_id='req-0000000c').status_code == 404
        assert runner.calls == []


def test_restart_resolves_orphaned_running_turn(env):
    runtime, runner, app = build(env)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client)
    from owner_chat_store import begin_turn, link_run
    with owner.connect(env[2]) as db:
        begin_turn(db, CID, 1, 'req-00000099', 'turn-orphan', 'Generate 2 molecules', 'Running…', 'running', algorithm_id='rl_diffusion')
        link_run(db, CID, 'turn-orphan', 'no-such-run')
    runtime2, _, app2 = build(env)  # make_app() reconciles
    with TestClient(app2, base_url=ORIGIN) as client:
        login(client)
        chat = client.get(BASE).json()['chats'][0]
        assert not chat.get('runActive')
        assert 'stopped before this run finished' in chat['messages'][-1]['content']


def test_without_runtime_the_stub_remains(env):
    tmp, pkg, state, dist = env
    app = owner.make_app(state, dist, tmp)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        assert client.get('/api/hulab/owner-status').json() == {'mode': 'local-owner', 'chat_available': False, 'native_execution': False, 'multi_user': False}
        draft(client)
        assert turn(client).status_code == 503


@pytest.mark.parametrize('spec,ok', [({'operator': '=', 'value': 0.9}, True), ({'operator': '>=', 'value': 0.9}, False),
                                     ({'operator': 'range', 'value': 0.8}, False), ({'op': 'eq', 'value': 0.9}, True),
                                     ({'operator': '>=', 'op': 'eq', 'value': 0.9}, False)])
def test_mapper_honours_the_operator_key(spec, ok):
    m = map_rl_diffusion({'parameters': {'n_samples': 2, 'requested_objectives': {'qed': spec}}})
    assert m.runnable is ok
    if ok:
        assert m.native_request['conditions'] == {'qed': 0.9}
