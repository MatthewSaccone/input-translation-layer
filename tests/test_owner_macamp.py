"""MAC-AMP through the authenticated research chat.

The MAC-AMP service is replaced by the fake in test_macamp_connector.py, which enforces the real
server's authentication. These tests prove the application wiring, the opt-in flag, the settings
route and that no secret is ever shown. They are NOT scientific evidence; only a real run is.
"""
import sys
import time

import pytest
from fastapi.testclient import TestClient

import owner_workbench as owner
from core.macamp_launcher import MacAmpLauncher
from core.macamp_service import MacAmpCredentials
from core.native_execution import MacAmpAdapter, NativeExecutionBridge, NativeSettings
from llm.interpreter import MacAmpSettings
from owner_research import ResearchRuntime
from tests.test_macamp_connector import GOOD_ROWS, KEY, TOKEN, FakeMacAmp
from tests.test_owner_research import (BASE, CID, HEADERS, ORIGIN, PASSWORD, FakeProvider, draft, intent, login,
                                       turn, wait_idle)

MAC_AGENT = {'agent_id': 'resource-mac-amp-peptides', 'agent_name': 'MAC-AMP Agent'}
CONNECTION = '/api/hulab/macamp-connection'


def mac_intent(**settings):
    return intent(algorithm_id='mac_amp', operation='peptide_generation', target_organism='E. coli', n_samples=None,
                  mac_amp_settings=MacAmpSettings(**({'num_samples': 2, 'max_length': 40} | settings)))


@pytest.fixture
def mac(tmp_path):
    fake = FakeMacAmp()
    state = tmp_path / 'state.sqlite3'
    dist = tmp_path / 'dist'
    dist.mkdir()
    (dist / 'index.html').write_text('fixture')
    owner.provision(state, 'owner@example.invalid', 'Owner', PASSWORD)
    yield tmp_path, state, dist, fake
    fake.close()


def build(mac, provider=None, *, enabled=True, link=True, key=KEY, launcher=None, creds=None):
    tmp, state, dist, fake = mac
    creds = creds or MacAmpCredentials(link=fake.link if link else '', api_key=key)
    settings = NativeSettings(runs_dir=tmp / 'runs', db_path=tmp / 'native.sqlite3', mac_config=creds,
                              mac_timeout_seconds=3600.0, lock_path=tmp / 'runs' / '.lock')
    bridge = NativeExecutionBridge(settings, adapters={'mac_amp': MacAmpAdapter(settings, poll_interval=0.0, sleep=lambda s: None)})
    runtime = ResearchRuntime(bridge, provider or FakeProvider(mac_intent()), lambda: owner.connect(state), macamp_enabled=enabled, macamp_launcher=launcher)
    return runtime, owner.make_app(state, dist, tmp, runtime=runtime)


def test_agent_is_refused_unless_enabled(mac):
    runtime, app = build(mac, enabled=False)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        r = turn(client, 'Generate 2 AMP sequences against E. coli')
        assert r.status_code == 400 and 'not connected' in r.json()['error']
        assert runtime.provider.calls == []
        assert client.get('/api/hulab/owner-status').json()['algorithms']['mac_amp']['ready'] is False


def test_verified_chat_run_reports_provenance_and_hides_secrets(mac):
    runtime, app = build(mac)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        assert turn(client, 'Generate 2 AMP sequences with maximum length 40 against E. coli').status_code == 200
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'MAC-AMP run complete' in reply and GOOD_ROWS[0]['sequence'] in reply
        assert 'not verified by the app' in reply  # no package dir configured: the reply must not imply a checkpoint check
        assert 'model-predicted scores' in reply and 'No peptide has been synthesised' in reply
        assert 'cuda' not in reply.lower()
        assert KEY not in reply and TOKEN not in reply
        runs = runtime.bridge.store.list_runs()
        assert len(runs) == 1 and runs[0]['state'] == 'COMPLETE_VERIFIED' and runs[0]['algorithm_id'] == 'mac_amp'


def test_tuning_setting_is_refused_not_ignored(mac):
    runtime, app = build(mac, FakeProvider(mac_intent(batch_size=16)))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        reply = turn(client, 'Generate 2 AMP sequences with batch size 16 against E. coli').json()['messages'][-1]['content']
        assert 'No run was started' in reply and 'batch_size' in reply
        assert runtime.bridge.store.list_runs() == []


def test_failed_service_run_is_reported_as_failure(mac):
    tmp, state, dist, fake = mac
    fake.opts.update(states=['running', 'failed'], message='Run interrupted')
    runtime, app = build(mac)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        assert turn(client, 'Generate 2 AMP sequences against E. coli').status_code == 200
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'No results were produced' in reply and 'Run interrupted' in reply
        assert [r['state'] for r in runtime.bridge.store.list_runs()] == ['FAILED']


def test_connection_route_needs_sign_in_and_never_returns_secrets(mac):
    runtime, app = build(mac, link=False, key='')
    with TestClient(app, base_url=ORIGIN) as client:
        assert client.get(CONNECTION).status_code == 401
        assert client.put(CONNECTION, headers=HEADERS, json={'api_key': KEY}).status_code == 401
        login(client)
        assert client.get(CONNECTION).json() == {
            'enabled': True,
            'link_set': False,
            'key_set': False,
            'ready': False,
            'reason': 'The MAC-AMP link is not set. Start MAC-AMP and enter the link it prints.',
            'launcher': {
                'available': False,
                'detail': '',
                'state': 'stopped'
            }
        }
        assert client.put(CONNECTION, headers=HEADERS, json={'link': 'http://example.com:80/#access_token=abc'}).status_code == 400
        assert client.put(CONNECTION, headers=HEADERS, json={'api_key': 'has space'}).status_code == 400
        assert client.put(CONNECTION, headers=HEADERS, json={'extra': 'x'}).status_code == 400
        ok = client.put(CONNECTION, headers=HEADERS, json={'link': mac[3].link, 'api_key': KEY})
        assert ok.status_code == 200 and ok.json()['ready'] is True and ok.json()['key_set'] is True
        assert KEY not in ok.text and TOKEN not in ok.text and KEY not in client.get(CONNECTION).text
        cleared = client.delete(CONNECTION, headers=HEADERS).json()
        assert cleared['link_set'] is False and cleared['key_set'] is False and cleared['ready'] is False


def test_connection_route_is_unavailable_when_disabled(mac):
    runtime, app = build(mac, enabled=False)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        assert client.get(CONNECTION).json() == {'enabled': False}
        assert client.put(CONNECTION, headers=HEADERS, json={'api_key': KEY}).status_code == 404


def test_service_is_started_and_stopped_from_settings(mac):
    fake = mac[3]
    creds = MacAmpCredentials(api_key=KEY)
    launcher = MacAmpLauncher(None, creds, command=[sys.executable, '-u', '-c', f"import time;print({fake.link!r});time.sleep(60)"],
                              stop_command=[sys.executable, '-c', "print('stopped')"])
    runtime, app = build(mac, creds=creds, launcher=launcher)
    with TestClient(app, base_url=ORIGIN) as client:
        assert client.post(CONNECTION + '/start', headers=HEADERS).status_code == 401
        login(client)
        assert client.get(CONNECTION).json()['launcher'] == {'available': True, 'state': 'stopped', 'detail': ''}
        assert client.post(CONNECTION + '/start', headers=HEADERS).status_code == 200
        deadline = time.time() + 15
        status = {}
        while time.time() < deadline:
            status = client.get(CONNECTION).json()
            if status['ready']:
                break
            time.sleep(0.2)
        assert status['ready'] is True and status['launcher']['state'] == 'running'
        assert TOKEN not in str(status) and KEY not in str(status)
        stopped = client.post(CONNECTION + '/stop', headers=HEADERS).json()
        assert stopped['link_set'] is False and stopped['launcher']['state'] == 'stopped'


def test_start_is_refused_when_mac_amp_is_not_installed_in_the_project(mac):
    runtime, app = build(mac, link=False, key='')
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        r = client.post(CONNECTION + '/start', headers=HEADERS)
        assert r.status_code == 400 and 'not installed' in r.json()['error']


def test_unconnected_macamp_turn_returns_needs_input_without_starting_run(mac):
    runtime, app = build(mac, link=False, key='')
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        r = turn(client, 'Generate 2 AMP sequences against E. coli')
        assert r.status_code == 200
        chat = r.json()
        assert not chat.get('runActive')
        reply = chat['messages'][-1]['content']
        assert 'No run was started' in reply and 'MAC-AMP link is not set' in reply and 'Settings' in reply
        assert runtime.bridge.store.list_runs() == []


def test_chinese_target_and_expanded_parse_target_succeed(mac):
    tmp, state, dist, fake = mac
    fake.opts['parsed_task'] = {'count': 2, 'max_length': 40, 'target': 'Escherichia coli'}
    zh_intent = intent(
        algorithm_id='mac_amp',
        operation='peptide_generation',
        target_organism='大肠杆菌',
        n_samples=None,
        mac_amp_settings=MacAmpSettings(num_samples=2, max_length=40),
    )
    runtime, app = build(mac, FakeProvider(zh_intent))
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        draft(client, MAC_AGENT)
        r = client.post(
            f'{BASE}/{CID}/turn',
            headers=HEADERS,
            json={'text': '生成2条针对大肠杆菌的抗菌肽', 'language': 'zh', 'revision': 1, 'request_id': 'req-zh-0001'},
        )
        assert r.status_code == 200
        reply = wait_idle(client)['messages'][-1]['content']
        assert 'MAC-AMP 运行完成，输出已验证。' in reply
