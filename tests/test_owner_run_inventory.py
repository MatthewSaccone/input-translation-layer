from fastapi.testclient import TestClient
from pathlib import Path
import pytest
import owner_workbench as owner
from core.standalone_runs import ARTIFACT_NAMES

ORIGIN='http://127.0.0.1:4174'
URL='/api/hulab/owner-run-inventory'
RUN='20261202T202121_712999Z'

@pytest.fixture
def local(tmp_path):
    root=tmp_path/'input-translation-layer';root.mkdir()
    dist=root/'dist';dist.mkdir()
    state=tmp_path/'private'/'owner.sqlite3'
    owner.provision(state,'owner@example.invalid','Owner','test-only-password')
    with TestClient(owner.make_app(state,dist,root),base_url=ORIGIN) as c:
        yield c,root

def login(c):
    assert c.post('/api/auth/sign-in/email',headers={'Origin':ORIGIN},json={'email':'owner@example.invalid','password':'test-only-password'}).status_code==200

def test_access(local):
    c,root=local
    assert c.get(URL).status_code==401
    login(c)
    assert c.get(URL,headers={'Origin':'https://example.invalid'}).status_code==403
    assert c.post(URL,headers={'Origin':ORIGIN}).status_code in (404,405)
    assert c.get(URL).headers['cache-control']=='no-store'
    assert c.get(URL).json()['status']=='directory_unavailable'

def test_read_only_metadata(local,monkeypatch):
    c,root=local;login(c)
    p=root.parent/'a_undergraduate'/'generated'/RUN;p.mkdir(parents=True)
    for n in ARTIFACT_NAMES:(p/n).write_bytes(b'fixture only')
    (p/'private.txt').write_text('private fixture')
    original=Path.open
    def guard(self,*args,**kwargs):
        if self.is_relative_to(p):raise AssertionError('Artifact opened')
        return original(self,*args,**kwargs)
    monkeypatch.setattr(Path,'open',guard)
    r=c.get(URL);assert r.status_code==200
    b=r.json();assert b['execution_enabled'] is False and b['scientific_validation']=='not_assessed'
    assert b['runs'][0]['artifact_count']==5 and b['runs'][0]['total_bytes']==60
    assert 'private fixture' not in r.text and 'private.txt' not in r.text and str(root.parent) not in r.text
    assert c.get(URL+'/'+RUN+'/samples.json').status_code==404
    assert c.get(URL+'?path=/').json()==b

def test_redirected_source_rejected(local):
    c,root=local;login(c)
    outside=root.parent/'other';outside.mkdir()
    try:(root.parent/'a_undergraduate').symlink_to(outside,target_is_directory=True)
    except OSError:pytest.skip('Symlinks unavailable')
    assert c.get(URL).json()['status']=='directory_unavailable'
