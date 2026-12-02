from concurrent.futures import ThreadPoolExecutor
import sqlite3
import pytest
from fastapi.testclient import TestClient
from core.review_api import create_app
from core.review_storage import SQLiteReviewStore
from core.demo_workflows import DemoWorkflows, DemoConflict

HEADERS={'X-Review-Mode':'demo'}
BASE='http://127.0.0.1:8765'

def client(db):
    return TestClient(create_app(db), base_url=BASE)

def create(c,template='success'):
    res=c.post('/demo-workflows',headers=HEADERS,json={'template':template})
    assert res.status_code==200
    return res.json()

def action(c,r,a):
    res=c.post(f"/demo-workflows/{r['workflow_id']}/action",headers=HEADERS,json={'revision':r['revision'],'action':a})
    assert res.status_code==200,res.text
    return res.json()

def test_successful_demo_and_restart(tmp_path):
    db=tmp_path/'local.sqlite3'
    with client(db) as c:
        r=create(c); assert r['status']=='draft' and r['completed_stages']==0
        r=action(c,r,'start')
        for n in range(1,5):
            r=action(c,r,'advance');assert r['completed_stages']==n
        assert r['status']=='completed' and not r['execution_enabled'] and not r['scientific_output']
        assert r['allowed_actions']==[] and len(r['events'])==6
        assert [e['stage'] for e in r['events'] if e['event']=='stage_completed']==[0,1,2,3]
        assert c.get('/jobs').json()==[]
    with client(db) as c:
        assert c.get('/demo-workflows/'+r['workflow_id']).json()==r
        assert c.get('/demo-workflows').json()['records']==[r]
    with sqlite3.connect(db) as conn:
        assert conn.execute('PRAGMA user_version').fetchone()[0]==2
        assert conn.execute('PRAGMA foreign_key_check').fetchall()==[]

def test_failure_retry_preserves_attempt_history(tmp_path):
    with client(tmp_path/'db') as c:
        r=action(c,create(c,'recoverable_failure'),'start');r=action(c,r,'advance');r=action(c,r,'advance')
        assert r['status']=='failed' and r['completed_stages']==1 and r['error']['code']=='DEMO_INJECTED_FAILURE'
        r=action(c,r,'retry');assert r['attempt']==2 and r['error'] is None
        for _ in range(3):r=action(c,r,'advance')
        assert r['status']=='completed'
        assert [(e['event'],e['attempt']) for e in r['events'] if e['stage']==1]==[('stage_failed',1),('retry_started',2),('stage_completed',2)]

@pytest.mark.parametrize('state',['draft','running','failed'])
def test_cancel_terminal(tmp_path,state):
    with client(tmp_path/'db') as c:
        r=create(c,'recoverable_failure')
        if state!='draft':r=action(c,r,'start')
        if state=='failed':r=action(c,action(c,r,'advance'),'advance')
        r=action(c,r,'cancel');assert r['status']=='cancelled' and r['allowed_actions']==[]
        assert c.post(f"/demo-workflows/{r['workflow_id']}/action",headers=HEADERS,json={'revision':r['revision'],'action':'advance'}).status_code==409

def test_api_rejects_arbitrary_payload_and_mode(tmp_path):
    with client(tmp_path/'db') as c:
        path='/demo-workflows'
        assert c.post(path,json={'template':'success'}).status_code==403
        assert c.post(path,headers={**HEADERS,'origin':'https://foreign.invalid'},json={'template':'success'}).status_code==403
        for body in [{'template':'arbitrary'}, {'template':'success','stages':['arbitrary']}, {'template':'success','command':'example'}]:
            assert c.post(path,headers=HEADERS,json=body).status_code==422
        r=create(c);p=f"{path}/{r['workflow_id']}/action"
        assert c.post(p,headers=HEADERS,json={'revision':0,'action':'advance'}).status_code==409
        assert c.post(p,headers=HEADERS,json={'revision':0,'action':'run'}).status_code==422
        assert c.get(path+'/'+'0'*32).status_code==404
        assert c.post(p,headers=HEADERS,json={'revision':0,'action':'start','input':'arbitrary'}).status_code==422
        assert c.post(p,headers=HEADERS,json={'revision':True,'action':'start'}).status_code==422
        assert c.post(p,headers=HEADERS,json={'revision':0,'action':'start'}).status_code==200
        assert c.post(p,headers=HEADERS,json={'revision':0,'action':'cancel'}).status_code==409

def test_concurrent_transition_only_once(tmp_path):
    store=DemoWorkflows(SQLiteReviewStore(tmp_path/'db'));r=store.create('success')
    def transition(a):
        try:return store.transition(r['workflow_id'],0,a)['status']
        except DemoConflict:return 'conflict'
    with ThreadPoolExecutor(max_workers=2) as pool:results=list(pool.map(transition,['start','cancel']))
    assert results.count('conflict')==1
    assert len(store.get(r['workflow_id'])['events'])==2

def test_transaction_rollback(tmp_path):
    db=tmp_path/'db'; store=DemoWorkflows(SQLiteReviewStore(db));r=store.create('success')
    with sqlite3.connect(db) as c:c.execute("CREATE TRIGGER deny_demo_event BEFORE INSERT ON demo_workflow_events BEGIN SELECT RAISE(ABORT, 'fixture'); END")
    with pytest.raises(sqlite3.IntegrityError):store.transition(r['workflow_id'],0,'start')
    assert store.get(r['workflow_id'])==r

def test_bounded_list(tmp_path):
    store=DemoWorkflows(SQLiteReviewStore(tmp_path/'db'))
    for _ in range(51):store.create('success')
    result=store.list();assert len(result['records'])==50 and result['truncated']
