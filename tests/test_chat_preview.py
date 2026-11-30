"""Chat review tests. No external or native model execution."""
import httpx
import pytest
from fastapi.testclient import TestClient
from core.chat_preview import EXAMPLES, FixtureIntentProvider, OllamaIntentProvider
from core.review_api import create_app
from core.review_jobs import ResourceRegistration
from core.review_storage import SQLiteReviewStore

BASE = 'http://127.0.0.1:8765'
HEADERS = {'X-Review-Mode': 'mock', 'Origin': BASE}

@pytest.fixture
def client(tmp_path):
    db = tmp_path / 'review.sqlite3'
    store = SQLiteReviewStore(db)
    store.register(ResourceRegistration('demo_metadata_only','rl_diffusion','model_ref'))
    store.register(ResourceRegistration('wrong_role','mac_amp','model_ref'))
    with TestClient(create_app(db), base_url=BASE) as c:
        yield c

def preview(c, text, refs=()):
    return c.post('/chat/preview', headers=HEADERS, json={'prompt': text, 'resource_refs': list(refs)})

def test_capabilities(client):
    assert client.get('/chat/capabilities').json() == {'mode':'offline_fixture','examples':list(EXAMPLES),'execution_ready':False}

def test_molecule_preview_and_queue(client):
    p=preview(client, EXAMPLES[0], ['demo_metadata_only']).json()
    assert p['validation_valid'] and p['preview']['status']=='review_preview_only'
    assert p['request']['parameters']['n_samples']==20
    assert p['execution_ready'] is False
    assert client.get('/jobs').json()==[]
    path='/chat/previews/'+p['preview_id']+'/queue'
    j=client.post(path, headers=HEADERS).json()
    assert j['status']=='queued_mock'
    assert client.post(path, headers=HEADERS).status_code==409
    j=client.post('/jobs/'+j['job_id']+'/complete-mock',headers=HEADERS).json()
    assert j['result']['scientific_output'] is False
    assert len(client.get('/jobs').json())==1

def test_mac_preview(client):
    p=preview(client,EXAMPLES[1]).json()
    assert p['validation_valid'] and p['preview']['status']=='config_preview_unverified'
    assert 'batch_size: 16' in p['preview']['yaml']
    assert p['execution_ready'] is False

def test_ambiguous_request(client):
    p=preview(client,EXAMPLES[2]).json()
    assert not p['validation_valid'] and p['preview_id'] is None
    assert p['preview']['issues']

def test_missing_reference(client):
    p=preview(client,EXAMPLES[0]).json()
    assert not p['validation_valid'] and p['preview_id'] is None

def test_wrong_role_reference(client):
    p=preview(client,EXAMPLES[0],['wrong_role']).json()
    assert p['resource_issues'] and p['preview_id'] is None

def test_unregistered_reference(client):
    assert preview(client,EXAMPLES[0],['unknown']).status_code==422

def test_unsupported_prompt_is_not_faked(client):
    assert preview(client,'unrelated prompt').status_code==422

def test_unknown_fields_and_mock_header(client):
    assert client.post('/chat/preview',headers=HEADERS,json={'prompt':EXAMPLES[0],'execution_ready':True}).status_code==422
    assert client.post('/chat/preview',json={'prompt':EXAMPLES[0]}).status_code==403
    assert client.post('/chat/preview',headers={**HEADERS,'Origin':'https://example.invalid'},json={'prompt':EXAMPLES[0]}).status_code==403

def test_body_limits(client):
    assert client.post('/chat/preview',headers=HEADERS,json={'prompt':'x'*17000}).status_code==400
    assert client.post('/chat/preview',headers=HEADERS,content='x').status_code==415
    assert client.post('/chat/previews/'+'0'*32+'/queue',headers=HEADERS,json={'preview':{}}).status_code==400

def test_ollama_schema_and_fixed_loopback(monkeypatch):
    intent=FixtureIntentProvider().extract(EXAMPLES[0],None)
    calls=[]
    def handler(req):
        calls.append(str(req.url))
        if req.url.path=='/api/tags':return httpx.Response(200,json={'models':[{'name':'local:latest'}]})
        import json
        body=json.loads(req.content)
        assert body['format']['type']=='object' and body['stream'] is False
        return httpx.Response(200,json={'message':{'content':intent.model_dump_json()}})
    real=httpx.Client
    def factory(**kwargs):
        assert kwargs['trust_env'] is False and kwargs['follow_redirects'] is False
        return real(transport=httpx.MockTransport(handler),**kwargs)
    monkeypatch.setattr(httpx,'Client',factory)
    assert OllamaIntentProvider('local').extract(EXAMPLES[0],None)==intent
    assert calls==['http://127.0.0.1:11434/api/tags','http://127.0.0.1:11434/api/chat']
    with pytest.raises(ValueError):OllamaIntentProvider('something-cloud')
