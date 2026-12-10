import json
from pathlib import Path
import uuid
import pytest
from fastapi.testclient import TestClient
import owner_workbench as owner

ORIGIN='http://127.0.0.1:4174'
HEADERS={'Origin':ORIGIN}
PASSWORD='a-test-only-password'

@pytest.fixture(scope='module')
def fixture(tmp_path_factory):
    root=tmp_path_factory.mktemp('owner')
    state=root/'private/owner.sqlite3';dist=root/'dist';dist.mkdir()
    (dist/'index.html').write_text('<html>fixture only</html>')
    (dist/'assets').mkdir();(dist/'assets/a.js').write_text('export const fixture=1')
    (root/'algorithms/mac_amp').mkdir(parents=True)
    owner.provision(state,'owner@example.invalid','Local Owner',PASSWORD)
    return state,dist,root

def client_for(fixture):
    state,dist,root=fixture
    return TestClient(owner.make_app(state,dist,root),base_url=ORIGIN)

def login(client):
    return client.post('/api/auth/sign-in/email',json={'email':'owner@example.invalid','password':PASSWORD},headers=HEADERS)

def test_real_login_and_cookie(fixture):
    with client_for(fixture) as client:
        assert client.get('/api/auth/get-session').json()=={'user':None}
        r=login(client);assert r.status_code==200
        assert 'httponly' in r.headers['set-cookie'].lower() and 'samesite=strict' in r.headers['set-cookie'].lower()
        assert client.get('/api/auth/get-session').json()['user']['email']=='owner@example.invalid'
        assert client.get('/api/platform/openai').json()=={'configured':False}
        state=fixture[0]
        with owner.connect(state) as db:
            salt,digest=db.execute('SELECT salt,digest FROM owner').fetchone();assert len(salt)==16 and len(digest)==32
            assert db.execute('SELECT digest FROM sessions').fetchone()[0]!=client.cookies.get(owner.COOKIE)
        assert PASSWORD.encode() not in state.read_bytes()

def test_failed_login_and_no_signup(fixture):
    with client_for(fixture) as client:
        assert client.post('/api/auth/sign-in/email',json={'email':'owner@example.invalid','password':'wrong'},headers=HEADERS).status_code==401
        assert client.get('/api/auth/get-session').json()=={'user':None}
        assert client.post('/api/auth/sign-up/email',json={},headers=HEADERS).status_code==403
        with pytest.raises(ValueError,match='owner already exists'):
            owner.provision(fixture[0],'other@example.invalid','Other',PASSWORD)

def test_session_revocation_and_expiry(fixture):
    with client_for(fixture) as client:
        assert login(client).status_code==200
        token=client.cookies.get(owner.COOKIE)
        assert client.post('/api/auth/sign-out',headers=HEADERS).status_code==200
        client.cookies.set(owner.COOKIE,token,domain='127.0.0.1',path='/api')
        assert client.get('/api/auth/get-session').json()=={'user':None}
        client.cookies.clear()
        assert login(client).status_code==200
        token=client.cookies.get(owner.COOKIE)
        with owner.connect(fixture[0]) as db:db.execute('UPDATE sessions SET expires=0 WHERE digest=?',(owner.token_hash(token),))
        assert client.get('/api/auth/get-session').json()=={'user':None}

def test_origin_and_unauthenticated_access(fixture):
    with client_for(fixture) as client:
        assert client.get('/api/hulab/owner-resources').status_code==401
        assert client.get('/api/hulab/owner-chats').status_code==401
        assert client.post('/api/hulab/owner-provider-check',headers=HEADERS,json={'check':True}).status_code==401
        assert client.post('/api/auth/sign-in/email',json={}).status_code==403
        assert client.get('/',headers={'host':'evil.example'}).status_code==403
        assert client.get('/',headers={'Origin':'http://evil.example'}).status_code==403
        assert client.get('/',headers={'Sec-Fetch-Site':'cross-site'}).status_code==403
        assert client.get('/').status_code==200
        assert client.get('/assets/a.js').status_code==200
        assert client.get('/.env').status_code==404
        assert client.get('/native/run').status_code==404
        assert client.post('/api/native/run',headers=HEADERS,json={}).status_code in (404,405)
        assert client.get('/api/auth/get-session').headers['cache-control']=='no-store'

def test_resource_preferences_persist(fixture):
    with client_for(fixture) as client:
        assert login(client).status_code==200
        items=client.get('/api/hulab/owner-resources').json()['resources']
        assert items[0]['directory_present'] is True and items[1]['directory_present'] is False
        assert all(not x['execution_enabled'] and x['availability']=='not_verified' for x in items)
        assert client.put('/api/hulab/owner-resources/mac_amp',headers=HEADERS,json={'saved':True}).status_code==200
        assert client.put('/api/hulab/owner-resources/unknown',headers=HEADERS,json={'saved':True}).status_code==404
        assert client.put('/api/hulab/owner-resources/mac_amp',headers=HEADERS,json={'saved':True,'execute':True}).status_code==400
    with client_for(fixture) as client:
        assert login(client).status_code==200
        assert client.get('/api/hulab/owner-resources').json()['resources'][0]['saved'] is True

def test_provider_check_is_explicit_and_metadata_only(fixture,monkeypatch):
    called=[]
    def fake(root):called.append(root);return {'status':'metadata_accessible','model':'gpt-4o-mini','chat_enabled':False}
    monkeypatch.setattr(owner,'check_provider',fake)
    with client_for(fixture) as client:
        assert login(client).status_code==200
        url='/api/hulab/owner-provider-check'
        assert client.post(url,headers=HEADERS,json={'prompt':'test'}).status_code==400
        assert not called
        assert client.post(url,headers=HEADERS,json={'check':True}).json()['chat_enabled'] is False
        assert len(called)==1
        assert client.get('/api/platform/openai').json()['configured'] is False

def test_retired_chat_preserves_history(fixture,monkeypatch):
    cid='chat-test-abc1';url=f'/api/hulab/owner-chats/{cid}/turn'
    messages=[{'role':'user','content':'Historical message'},{'role':'assistant','content':'Historical response'}]
    with owner.connect(fixture[0]) as db:
        db.execute('INSERT INTO active_help_chats VALUES(?,?,?,?,?,?)',(cid,1,100,100,'Historical record',json.dumps(messages)))
    def fail(*args):pytest.fail('chat must not call provider')
    monkeypatch.setattr(owner,'check_provider',fail)
    with client_for(fixture) as client:
        assert client.post(url,headers=HEADERS,json={}).status_code==401
        assert login(client).status_code==200
        before=client.get('/api/hulab/owner-chats').json()
        assert before['chats'][0]['messages']==messages
        for text in ('Hello','/help themes','Research request'):
            r=client.post(url,headers=HEADERS,json={'text':text,'language':'en','revision':1,'request_id':str(uuid.uuid4())})
            assert r.status_code==503 and r.json()['code']=='research_chat_unavailable'
        assert client.get('/api/hulab/owner-chats').json()==before
        assert client.get('/api/hulab/owner-status').json()['chat_available'] is False
    with client_for(fixture) as client:
        assert login(client).status_code==200
        assert client.get('/api/hulab/owner-chats').json()==before
        assert client.request('DELETE',f'/api/hulab/owner-chats/{cid}',headers=HEADERS,json={'revision':0}).status_code==409
        assert client.request('DELETE',f'/api/hulab/owner-chats/{cid}',headers=HEADERS,json={'revision':1}).status_code==200

def test_login_rate_limit_persists(tmp_path):
    state=tmp_path/'owner.sqlite3';dist=tmp_path/'dist';dist.mkdir()
    owner.provision(state,'owner@example.invalid','Local Owner',PASSWORD)
    with owner.connect(state) as db:db.execute('INSERT INTO login_throttle VALUES(1,6,?)',(int(owner.time.time()),))
    with TestClient(owner.make_app(state,dist,tmp_path),base_url=ORIGIN) as client:
        assert login(client).status_code==429
        assert client.get('/api/auth/get-session').json()=={'user':None}
