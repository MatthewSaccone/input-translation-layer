"""Account draft identity only: no scientific runtime or provider calls."""
import json
import pytest
from fastapi.testclient import TestClient
import owner_workbench as owner

ORIGIN='http://127.0.0.1:4174'
HEADERS={'Origin':ORIGIN}
PASSWORD='test-only-password-2026'
BASE='/api/hulab/owner-chats'
CID='chat-draft-a1'

@pytest.fixture(scope='module')
def state(tmp_path_factory):
    root=tmp_path_factory.mktemp('draft')
    path=root/'state.sqlite3'; dist=root/'dist';dist.mkdir()
    (dist/'index.html').write_text('fixture')
    owner.provision(path,'owner@example.invalid','Owner',PASSWORD)
    return path,dist,root


def client_for(state):
    return TestClient(owner.make_app(*state),base_url=ORIGIN)


def login(client):
    assert client.post('/api/auth/sign-in/email',headers=HEADERS,json={'email':'owner@example.invalid','password':PASSWORD}).status_code==200


def selection(agent_id='agent-example-a1',name='Draft Agent',revision=0):
    return {'agent_id':agent_id,'agent_name':name,'revision':revision}


def test_requires_session_and_same_origin(state):
    with client_for(state) as client:
        assert client.put(BASE+'/'+CID+'/agent',headers=HEADERS,json=selection()).status_code==401
        login(client)
        assert client.put(BASE+'/'+CID+'/agent',headers={'Origin':'http://evil.example'},json=selection()).status_code==403
        assert client.put(BASE+'/'+CID+'/agent',json=selection()).status_code==403


def test_selection_persists_switches_and_deletes(state,monkeypatch):
    def fail(*args):pytest.fail('Selection must not call provider')
    monkeypatch.setattr(owner,'check_provider',fail)
    route=BASE+'/'+CID
    with client_for(state) as client:
        login(client)
        r=client.put(route+'/agent',headers=HEADERS,json=selection())
        assert r.status_code==200
        first=r.json();assert first['isDraft'] and first['messages']==[] and first['agentId']=='agent-example-a1' and first['revision']==1
        assert first['tools']=={} and first['pending'] is None
        assert client.put(route+'/agent',headers=HEADERS,json=selection()).status_code==409
        second=client.put(route+'/agent',headers=HEADERS,json=selection('agent-other-b2','本地 Agent',1)).json()
        assert second['id']==CID and second['createdAt']==first['createdAt'] and second['revision']==2
        assert second['agentName']=='本地 Agent' and second['messages']==[]
        assert client.post(route+'/turn',headers=HEADERS,json={'text':'Test draft'}).status_code==503
        assert client.get(BASE).json()['chats']==[second]
        client.post('/api/auth/sign-out',headers=HEADERS)
        assert client.get(BASE).status_code==401
    with client_for(state) as client:
        login(client)
        assert client.get(BASE).json()['chats']==[second]
        assert client.request('DELETE',route,headers=HEADERS,json={'revision':1}).status_code==409
        assert client.request('DELETE',route,headers=HEADERS,json={'revision':2}).status_code==200
    with owner.connect(state[0]) as db:
        assert db.execute('SELECT COUNT(*) FROM draft_chat_agents').fetchone()[0]==0


def test_drafts_are_independent(state):
    with client_for(state) as client:
        login(client)
        a=client.put(BASE+'/chat-first-a1/agent',headers=HEADERS,json=selection()).json()
        b=client.put(BASE+'/chat-second-b2/agent',headers=HEADERS,json=selection('agent-other-b2','Other')).json()
        assert a['agentId']!=b['agentId']
        assert client.put(BASE+'/chat-first-a1/agent',headers=HEADERS,json=selection('agent-third-c3','Third',1)).status_code==200
        assert next(c for c in client.get(BASE).json()['chats'] if c['id']==b['id'])==b


def test_historical_chat_and_invalid_payloads(state):
    cid='chat-history-h1'
    messages=[{'role':'user','content':'Historical text'}]
    with owner.connect(state[0]) as db:
        db.execute('INSERT INTO active_help_chats VALUES(?,?,?,?,?,?)',(cid,1,100,100,'History',json.dumps(messages)))
    with client_for(state) as client:
        login(client)
        original=client.get(BASE).json()
        assert client.put(BASE+'/'+cid+'/agent',headers=HEADERS,json=selection(revision=1)).status_code==409
        for bad in ({**selection(),'instructions':'do not accept'}, selection('bad/id'),selection(name='\x00bad'),selection(revision=True), selection(name=' '*5),selection(agent_id='direct')):
            assert client.put(BASE+'/chat-invalid-a1/agent',headers=HEADERS,json=bad).status_code==400
        assert client.get(BASE).json()==original
