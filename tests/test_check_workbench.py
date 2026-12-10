import json
from urllib.error import HTTPError
import check_workbench as checker
import launch_workbench as launcher


def test_check_suite_uses_review_identity_and_never_sends_writes(monkeypatch):
    def response(url,headers=None):
        if headers and headers.get('Origin') or url.endswith('8765/chat-archive'):
            raise HTTPError(url,403,'Forbidden',None,None)
        if url==checker.FRONT+'/':return 200,b'<html></html>','text/html'
        if url.endswith('/api/auth/get-session'):data={'user':{'id':'local-preview'}}
        elif url.endswith('/api/platform/openai'):data={'configured':False}
        elif url.endswith('/api/hulab/chat-archive'):
            assert headers=={'X-HULAB-Archive':'1'}
            data={'archives':[]}
        else:data={'mode':'review_only','execution_enabled':False,'status':'ok','storage':'not_present'}
        return 200,json.dumps(data).encode(),'application/json'
    monkeypatch.setattr(checker,'response',response)
    assert len(checker.check_suite())==9
    assert all(ok for _,ok in map(checker.run_check,checker.check_suite()))
    assert len(checker.check_suite(frontend_only=True))==4


def test_check_rejects_wrong_backend(monkeypatch):
    monkeypatch.setattr(checker,'response',lambda *a,**k:(200,b'{"mode":"wrong","execution_enabled":true}', 'application/json'))
    assert not checker.run_check(checker.check_suite()[4])[1]


def test_child_environment_does_not_inherit_secrets(monkeypatch):
    for key in ('OPENAI_API_KEY','MAC_AMP_ACCESS_TOKEN','VITE_PRIVATE_KEY','HULAB_ARCHIVE_TOKEN','NODE_OPTIONS'):
        monkeypatch.setenv(key,'must not be inherited')
    assert not any(k in launcher.child_env() for k in ('OPENAI_API_KEY','MAC_AMP_ACCESS_TOKEN','VITE_PRIVATE_KEY','HULAB_ARCHIVE_TOKEN','NODE_OPTIONS'))
