import sqlite3
from pathlib import Path
from fastapi.testclient import TestClient
from workbench_review_api import create_app, review_summary

BASE='http://127.0.0.1:8765'

def test_missing_database_is_not_created(tmp_path):
    db=tmp_path/'review.sqlite3'
    assert review_summary(db)['storage']=='not_present'
    assert not db.exists()

def test_existing_database_read_only_counts(tmp_path):
    db=tmp_path/'review.sqlite3'
    with sqlite3.connect(db) as conn:
        conn.executescript('CREATE TABLE conversations(id TEXT); INSERT INTO conversations VALUES ("private"); CREATE TABLE jobs(id TEXT); INSERT INTO jobs VALUES ("demo");')
    before=db.read_bytes()
    with TestClient(create_app(db),base_url=BASE) as c:
        assert c.get('/health').json()['execution_enabled'] is False
        result=c.get('/summary').json()
        assert result=={'mode':'review_only','execution_enabled':False,'storage':'available','saved_conversations':1,'mock_review_jobs':1}
        for path in ['/native/execute','/conversations','/jobs','/openapi.json','/summary?path=x']:
            assert c.get(path).status_code==404
        assert c.post('/summary',json={'x':1}).status_code==404
        assert c.get('/summary',headers={'origin':'https://example.com'}).status_code==403
        assert c.get('/summary',headers={'host':'example.com'}).status_code==403
    assert db.read_bytes()==before

def test_invalid_database_is_reported_without_repair(tmp_path):
    db=tmp_path/'review.sqlite3';db.write_bytes(b'invalid')
    assert review_summary(db)['storage']=='unavailable'
    assert db.read_bytes()==b'invalid'

def test_uninitialized_tables_are_not_falsely_reported_as_zero(tmp_path):
    db=tmp_path/'review.sqlite3'
    with sqlite3.connect(db) as conn:conn.execute('CREATE TABLE unrelated(id TEXT)')
    result=review_summary(db)
    assert result['storage']=='available'
    assert result['saved_conversations'] is None and result['mock_review_jobs'] is None

CID='a'*32
OTHER='b'*32
H={'X-HULAB-History':'1'}

def history_fixture(db):
    with sqlite3.connect(db) as conn:
        conn.executescript('''CREATE TABLE conversations(id TEXT PRIMARY KEY,revision INTEGER,title TEXT,updated_at TEXT);
        CREATE TABLE conversation_turns(conversation_id TEXT,revision INTEGER,prompt TEXT,effective_prompt TEXT,action TEXT,resource_refs TEXT,review TEXT,job_id TEXT,PRIMARY KEY(conversation_id,revision));''')
        conn.executemany('INSERT INTO conversations VALUES (?,?,?,?)',[(CID,1,'Earlier note','2026-12-01'),(OTHER,3,'Latest note','2026-12-02')])
        conn.execute('INSERT INTO conversation_turns VALUES (?,?,?,?,?,?,?,?)',(CID,1,'Original note','not exposed','review','private ref','private review','private job'))
        conn.execute('INSERT INTO conversation_turns VALUES (?,?,?,?,?,?,?,?)',(OTHER,2,'x'*4100,'not exposed','review','private ref','private review','private job'))


def test_history_lists_and_opens_existing_conversations_without_writes(tmp_path):
    db=tmp_path/'history.sqlite3';history_fixture(db);before=db.read_bytes()
    with TestClient(create_app(db),base_url=BASE) as c:
        r=c.get('/history',headers=H);assert r.status_code==200
        assert r.json()['conversations']==[
            {'id':OTHER,'title':'Latest note','updated_at':'2026-12-02','turn_count':1},
            {'id':CID,'title':'Earlier note','updated_at':'2026-12-01','turn_count':1}]
        detail=c.get('/history/'+CID,headers=H)
        assert detail.headers['cache-control']=='no-store'
        assert detail.json()['turns']==[{'revision':1,'prompt':'Original note','truncated':0}]
        assert set(detail.json())=={'mode','execution_enabled','storage','conversation','turns','limit'}
        assert c.get('/history/'+OTHER,headers=H).json()['turns']==[{'revision':2,'prompt':'x'*4000,'truncated':1}]
        assert c.get('/history/'+'c'*32,headers=H).json()['storage']=='not_found'
    assert db.read_bytes()==before


def test_history_access_restricted_to_explicit_read_only_routes(tmp_path):
    db=tmp_path/'history.sqlite3';history_fixture(db)
    with TestClient(create_app(db),base_url=BASE) as c:
        assert c.get('/history').status_code==403
        assert c.get('/history',headers={**H,'sec-fetch-site':'cross-site'}).status_code==403
        assert c.get('/history',headers={**H,'origin':'https://example.com'}).status_code==403
        assert c.get('/history',headers={**H,'host':'example.com'}).status_code==403
        for path in ['/history?limit=10000','/history/bad','/history/'+CID+'/extra','/native/execute']:
            assert c.get(path,headers=H).status_code==404
        assert c.post('/history',headers=H,json={'prompt':'note'}).status_code==404
        assert c.delete('/history/'+CID,headers=H).status_code==404


def test_history_missing_and_incompatible_database(tmp_path):
    db=tmp_path/'history.sqlite3'
    with TestClient(create_app(db),base_url=BASE) as c:
        assert c.get('/history',headers=H).json()['storage']=='not_present'
        assert not db.exists()
        with sqlite3.connect(db) as conn: conn.execute('CREATE TABLE unrelated(id TEXT)')
        assert c.get('/history',headers=H).json()['storage']=='unavailable'


def test_history_limits(tmp_path):
    db=tmp_path/'history.sqlite3';history_fixture(db)
    with sqlite3.connect(db) as conn:
        conn.executemany('INSERT INTO conversations VALUES (?,?,?,?)',[(f'{i:032x}',0,'Note','2026-12-03') for i in range(120)])
        conn.executemany('INSERT INTO conversation_turns VALUES (?,?,?,?,?,?,?,?)',[(CID,i,'Note','','','','','') for i in range(2,65)])
    with TestClient(create_app(db),base_url=BASE) as c:
        assert len(c.get('/history',headers=H).json()['conversations'])==100
        assert len(c.get('/history/'+CID,headers=H).json()['turns'])==50
