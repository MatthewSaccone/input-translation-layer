"""Persistent local conversation tests; no real model or scientific execution."""
from concurrent.futures import ThreadPoolExecutor
from fastapi.testclient import TestClient
import pytest

from core.chat_preview import EXAMPLES, FixtureIntentProvider
from core.review_api import create_app
from core.review_jobs import ResourceRegistration
from core.review_storage import SQLiteReviewStore

BASE = 'http://127.0.0.1:8765'
HEADERS = {'Origin': BASE, 'X-Review-Mode': 'mock'}
REF = 'demo_metadata_only'


@pytest.fixture
def database(tmp_path):
    path = tmp_path / 'review.sqlite3'
    SQLiteReviewStore(path).register(ResourceRegistration(REF, 'rl_diffusion', 'model_ref'))
    return path


def client(db, provider=None):
    return TestClient(create_app(db, chat_provider=provider), base_url=BASE)


def create(c):
    response = c.post('/conversations', headers=HEADERS)
    assert response.status_code == 200
    return response.json()


def turn(c, record, prompt=EXAMPLES[0], refs=(), action='new'):
    return c.post(f"/conversations/{record['id']}/turns", headers=HEADERS,
                  json={'revision': record['revision'], 'prompt': prompt,
                        'resource_refs': list(refs), 'action': action})


def approve(c, record):
    return c.post(f"/conversations/{record['id']}/approve", headers=HEADERS,
                  json={'revision': record['revision']})


def test_clarify_resources_and_persist_after_restart(database):
    with client(database) as c:
        record = create(c)
        missing = turn(c, record).json()
        assert not missing['turns'][0]['can_approve']
        assert 'Clarification required' in missing['turns'][0]['review']['message']
        assert approve(c, missing).status_code == 409
        ready = turn(c, missing, 'Retry with selected resources', [REF], 'retry').json()
        assert len(ready['turns']) == 2 and ready['turns'][-1]['can_approve']
        assert ready['turns'][0]['review']['validation_valid'] is False
        assert c.get('/jobs').json() == []
    with client(database) as c:
        saved = c.get(f"/conversations/{record['id']}").json()
        assert saved == ready
        assert c.get('/conversations').json()[0]['id'] == record['id']
        approved = approve(c, saved).json()
        jid = approved['turns'][-1]['job_id']
        assert c.get(f'/jobs/{jid}').json()['status'] == 'queued_mock'
        assert approve(c, saved).status_code == 409
        result = c.post(f'/jobs/{jid}/complete-mock', headers=HEADERS).json()
        assert result['result']['scientific_output'] is False
    with client(database) as c:
        assert c.get(f"/conversations/{record['id']}").json() == approved
        assert c.get(f'/jobs/{jid}').json()['status'] == 'completed_mock'


def test_replacement_invalidates_previous_approval(database):
    with client(database) as c:
        first = turn(c, create(c), refs=[REF]).json()
        second = turn(c, first, EXAMPLES[2], action='replace').json()
        assert not second['turns'][0]['can_approve']
        assert not second['turns'][1]['can_approve']
        assert approve(c, first).status_code == 409
        assert approve(c, second).status_code == 409
        assert c.get('/jobs').json() == []
        assert turn(c, first, refs=[REF]).status_code == 409


def test_local_provider_receives_context_only_for_followup(database):
    class LocalTestProvider:
        mode = 'local_ollama'
        def __init__(self): self.prompts = []
        def extract(self, prompt, specs):
            self.prompts.append(prompt)
            return FixtureIntentProvider().extract(EXAMPLES[0], specs)
    provider = LocalTestProvider()
    with client(database, provider) as c:
        first = turn(c, create(c), refs=[REF]).json()
        next_record = turn(c, first, 'Please review the same request', refs=[REF], action='followup').json()
        assert len(provider.prompts) == 2
        assert provider.prompts[0] == EXAMPLES[0]
        assert 'Previous structured research request' in provider.prompts[1]
        assert 'Please review the same request' in provider.prompts[1]
        assert REF not in provider.prompts[1]
        assert next_record['turns'][-1]['can_approve']
        # New request does not include previous context.
        turn(c, next_record, EXAMPLES[0], [REF], 'new')
        assert provider.prompts[-1] == EXAMPLES[0]


def test_offline_freeform_followup_is_not_faked(database):
    with client(database) as c:
        first = turn(c, create(c), refs=[REF]).json()
        assert turn(c, first, 'Review that again', [REF], 'followup').status_code == 422
        assert c.get(f"/conversations/{first['id']}").json() == first
        assert turn(c, first, 'arbitrary text', [REF], 'replace').status_code == 422


def test_conversation_isolation_and_unknown_ids(database):
    with client(database) as c:
        first = turn(c, create(c), refs=[REF]).json()
        second = create(c)
        assert c.get(f"/conversations/{second['id']}").json()['turns'] == []
        assert approve(c, second).status_code == 422
        assert c.get('/conversations/'+'0'*32).status_code == 404
        assert c.get('/conversations/not-an-id').status_code == 404
        assert first['id'] != second['id']


def test_request_guards(database):
    with client(database) as c:
        path = f"/conversations/{create(c)['id']}/turns"
        body = {'revision':0, 'prompt': EXAMPLES[0], 'resource_refs': [REF], 'action':'new'}
        assert c.post(path, json=body).status_code == 403
        assert c.post(path, headers={**HEADERS,'Origin':'https://example.invalid'},json=body).status_code == 403
        assert c.post(path, headers=HEADERS,json={**body,'execution_ready':True}).status_code == 422
        assert c.post(path, headers=HEADERS,json={**body,'resource_refs':['unknown']}).status_code == 422
        assert c.post(path, headers=HEADERS,json={**body,'prompt':'x'*17000}).status_code == 400
        assert c.post(path, headers=HEADERS,json={**body,'action':'execute'}).status_code == 422
        assert c.post(path, headers=HEADERS,json={**body,'action':'retry'}).status_code == 422


def test_concurrent_approval_is_atomic(database):
    with client(database) as c:
        record = turn(c, create(c), refs=[REF]).json()
    def attempt(_):
        with client(database) as c:
            return approve(c, record).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, range(2))) == [200,409]
    with client(database) as c:
        saved = c.get(f"/conversations/{record['id']}").json()
        assert len(c.get('/jobs').json()) == 1
        assert saved['turns'][-1]['job_id'] == c.get('/jobs').json()[0]['job_id']
