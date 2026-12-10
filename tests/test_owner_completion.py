import uuid
import pytest
from fastapi.testclient import TestClient
import owner_workbench as owner
from check_account_workbench import checks

ORIGIN='http://127.0.0.1:4174'
HEADERS={'Origin':ORIGIN}
PASSWORD='test-password-not-real'

@pytest.fixture
def fixture(tmp_path):
    state=tmp_path/'owner.sqlite3';dist=tmp_path/'dist';dist.mkdir()
    (dist/'index.html').write_text('<html>Account fixture</html>')
    owner.provision(state,'owner@example.invalid','Test',PASSWORD)
    return state,dist,tmp_path

def login(client):
    assert client.post('/api/auth/sign-in/email',headers=HEADERS,json={'email':'owner@example.invalid','password':PASSWORD}).status_code==200

def turn(text,revision=0,language='en'):
    return {'text':text,'revision':revision,'request_id':str(uuid.uuid4()),'language':language}

@pytest.mark.parametrize('background',[False,True])
def test_readiness(fixture,background):
    with TestClient(owner.make_app(*fixture),base_url=ORIGIN) as client:
        def fetch(path,headers):
            result=client.get(path,headers=headers)
            return result.status_code,result.content,result.headers
        results=checks(fetch,background)
        assert len(results)==9 and all(ok for _,ok in results)


