import sqlite3
from fastapi.testclient import TestClient
from workbench_review_api import create_app
from workbench_chat_archive import read_archive, save_snapshot
import pytest

TOKEN='test-token'
H={'X-HULAB-Archive-Token':TOKEN}
BASE='http://127.0.0.1:8765'
VALUE={'title':'Project discussion','messages':[{'role':'user','text':'Hello'},{'role':'assistant','text':'Welcome'}]}


def test_archive_is_independent_and_idempotent(tmp_path):
    db=tmp_path/'review.sqlite3'
    with sqlite3.connect(db) as conn:conn.execute('CREATE TABLE conversations(id TEXT)')
    before=db.read_bytes()
    with TestClient(create_app(db,archive_token=TOKEN),base_url=BASE) as c:
        assert c.get('/chat-archive',headers=H).json()=={'archives':[]}
        assert not (tmp_path/'workbench-chat-archive.sqlite3').exists()
        r=c.post('/chat-archive',headers=H,json=VALUE);assert r.status_code==200
        key=r.json()['id'];assert not r.json()['already_saved']
        assert c.post('/chat-archive',headers=H,json=VALUE).json()['already_saved']
        assert len(c.get('/chat-archive',headers=H).json()['archives'])==1
        assert c.get('/chat-archive/'+key,headers=H).json()['snapshot']['messages']==VALUE['messages']
    with TestClient(create_app(db,archive_token=TOKEN),base_url=BASE) as c:
        assert c.get('/chat-archive/'+key,headers=H).json()['snapshot']['title']==VALUE['title']
    assert db.read_bytes()==before


def test_archive_rejects_unpaired_and_foreign_access(tmp_path):
    with TestClient(create_app(tmp_path/'review.sqlite3',archive_token=TOKEN),base_url=BASE) as c:
        for headers in [{},{'X-HULAB-Archive-Token':'wrong'},{**H,'origin':'https://foreign.invalid'},{**H,'sec-fetch-site':'cross-site'},{**H,'host':'foreign.invalid'}]:
            assert c.get('/chat-archive',headers=headers).status_code==403
            assert c.post('/chat-archive',headers=headers,json=VALUE).status_code==403
        assert c.get('/chat-archive?anything=1',headers=H).status_code==404
        assert c.delete('/chat-archive',headers=H).status_code==404
        assert c.get('/native/execute',headers=H).status_code==404
    assert not (tmp_path/'workbench-chat-archive.sqlite3').exists()


def test_archive_rejects_extra_fields_and_oversize(tmp_path):
    with TestClient(create_app(tmp_path/'review.sqlite3',archive_token=TOKEN),base_url=BASE) as c:
        for bad in [{**VALUE,'tools':[]},{**VALUE,'messages':[{'role':'tool','text':'bad'}]},{**VALUE,'messages':[{'role':'user','text':'x'*8001}]},{**VALUE,'messages':[]}]:
            assert c.post('/chat-archive',headers=H,json=bad).status_code==400
        assert c.post('/chat-archive',headers={**H,'content-type':'application/json'},content=b'x'*131073).status_code==413
    assert not (tmp_path/'workbench-chat-archive.sqlite3').exists()


def test_archive_integrity(tmp_path):
    db=tmp_path/'archive.sqlite3'
    key=save_snapshot(db,VALUE)['id']
    with sqlite3.connect(db) as conn:conn.execute('UPDATE chat_archive SET snapshot=?', ('{}',))
    with pytest.raises(ValueError):read_archive(db,key)


def test_archive_refuses_legacy_database_alias(tmp_path):
    db=tmp_path/'review.sqlite3'
    with sqlite3.connect(db) as conn:conn.execute('CREATE TABLE conversations(id TEXT)')
    before=db.read_bytes()
    archive=tmp_path/'workbench-chat-archive.sqlite3'
    import os
    try:os.link(db,archive)
    except OSError:pytest.skip('Hard links unavailable')
    with TestClient(create_app(db,archive_token=TOKEN),base_url=BASE) as c:
        assert c.post('/chat-archive',headers=H,json=VALUE).status_code==503
    assert db.read_bytes()==before
