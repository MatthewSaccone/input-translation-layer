"""OpenAI wiring tests use an in-process SDK double: no network or real key."""
import sys
from types import SimpleNamespace

from fastapi.testclient import TestClient
from core.chat_preview import EXAMPLES, FixtureIntentProvider
from core.review_api import create_app
from core.review_jobs import ResourceRegistration
from core.review_storage import SQLiteReviewStore
from llm.interpreter import ExtractedIntent, OpenAIIntentProvider

BASE = 'http://127.0.0.1:8765'
HEADERS = {'Origin': BASE, 'X-Review-Mode': 'mock'}


def stub_sdk(monkeypatch, *, fail=False, refuse=False):
    calls = []
    class SDKError(Exception): pass
    class SDK:
        def __init__(self, **options):
            calls.append(('client', options))
            self.responses = SimpleNamespace(parse=self.parse)
        def parse(self, **kwargs):
            calls.append(('parse', kwargs))
            if fail:
                raise SDKError('private upstream response must not leak')
            intent = FixtureIntentProvider().extract(EXAMPLES[0], None)
            return SimpleNamespace(output_parsed=None if refuse else intent)
        def close(self): calls.append(('close', None))
    monkeypatch.setitem(sys.modules, 'openai', SimpleNamespace(OpenAI=SDK, OpenAIError=SDKError))
    monkeypatch.setenv('OPENAI_API_KEY', 'synthetic-test-key')
    return calls


def test_openai_provider_reuses_structured_contract(monkeypatch):
    calls = stub_sdk(monkeypatch)
    monkeypatch.setenv('OPENAI_MODEL', 'configured-model')
    provider = OpenAIIntentProvider()
    assert provider.mode == 'openai_api'
    assert provider.extract('Synthetic example', None).algorithm_id == 'rl_diffusion'
    assert calls[0][1]['base_url'] == 'https://api.openai.com/v1'
    assert calls[0][1]['timeout'] == 60
    assert calls[1][1]['model'] == 'configured-model'
    assert calls[1][1]['text_format'] is ExtractedIntent
    assert calls[1][1]['store'] is False
    assert calls[-1][0] == 'close'


def test_openai_conversation_followup_stays_local_except_extraction(monkeypatch, tmp_path):
    calls = stub_sdk(monkeypatch)
    db = tmp_path / 'review.sqlite3'
    SQLiteReviewStore(db).register(ResourceRegistration('private-resource-reference', 'rl_diffusion', 'model_ref'))
    with TestClient(create_app(db, chat_provider=OpenAIIntentProvider('test-model')), base_url=BASE) as c:
        assert c.get('/chat/capabilities').json()['mode'] == 'openai_api'
        record = c.post('/conversations', headers=HEADERS).json()
        url = f"/conversations/{record['id']}/turns"
        first = c.post(url, headers=HEADERS, json={'revision': 0, 'prompt': 'Synthetic first request', 'resource_refs': ['private-resource-reference'], 'action': 'new'})
        assert first.status_code == 200
        second = c.post(url, headers=HEADERS, json={'revision': 1, 'prompt': 'Review the same request again', 'resource_refs': ['private-resource-reference'], 'action': 'followup'})
        assert second.status_code == 200
        requests = [value for name, value in calls if name == 'parse']
        assert len(requests) == 2
        assert 'Previous structured research request' in str(requests[1]['input'])
        assert 'private-resource-reference' not in str(requests)
        assert c.get('/jobs').json() == []
        assert second.json()['turns'][-1]['review']['execution_ready'] is False


def test_api_failures_are_sanitized_and_do_not_save_turns(monkeypatch, tmp_path):
    for scenario in ({'fail': True}, {'refuse': True}):
        stub_sdk(monkeypatch, **scenario)
        with TestClient(create_app(tmp_path / 'review.sqlite3', chat_provider=OpenAIIntentProvider('test-model')), base_url=BASE) as c:
            record = c.post('/conversations', headers=HEADERS).json()
            response = c.post(f"/conversations/{record['id']}/turns", headers=HEADERS, json={'revision': 0, 'prompt': 'Synthetic request', 'resource_refs': [], 'action': 'new'})
            assert response.status_code == 503
            assert 'private upstream response' not in response.text
            assert 'OpenAI interpretation failed' in response.text
            assert c.get(f"/conversations/{record['id']}").json()['turns'] == []
