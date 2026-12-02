from fastapi.testclient import TestClient
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle

RUN='20261202T202121_712999Z'
URL='/experiments/review-notes'
HEAD={'X-Review-Mode':'notes'}
BODY={'run_id':RUN,'revision':0,'label':'follow_up','note':'Check inventory documentation.'}

def client(tmp_path, root):
    return TestClient(create_app(tmp_path/'test.sqlite',rl_diffusion_bundle=RlDiffusionBundle(root)),base_url='http://127.0.0.1:8765')

def fixture(tmp_path):
    root=tmp_path/'source'; p=root/'generated'/RUN; p.mkdir(parents=True); (p/'samples.json').write_bytes(b'fixture'); return root

def snapshot(c):
    assert c.post('/experiments/standalone/snapshot',headers={'X-Review-Mode':'inventory'}).json()['saved_count']==1

def test_saved_notes_persist_and_do_not_modify_observations(tmp_path):
    root=fixture(tmp_path)
    with client(tmp_path,root) as c:
        snapshot(c); before=c.get('/experiments/results').json()['records'][0]
        assert before.pop('administrative_review') is None
        res=c.post(URL,json=BODY,headers=HEAD); assert res.status_code==200; assert res.json()['revision']==1
        after=c.get('/experiments/results').json()['records'][0]; assert after.pop('administrative_review')['note']==BODY['note']; assert before==after
        assert c.get('/jobs').json()==[]
    with client(tmp_path,root) as c:
        assert c.get('/experiments/results').json()['records'][0]['administrative_review']['revision']==1
        snapshot(c); assert c.get('/experiments/results').json()['records'][0]['administrative_review']['note']==BODY['note']

def test_unsaved_and_foreign_source_rejected(tmp_path):
    root=fixture(tmp_path)
    with client(tmp_path,root) as c:
        assert c.post(URL,json=BODY,headers=HEAD).status_code==404
        snapshot(c); assert c.post(URL,json=BODY,headers=HEAD).status_code==200
    with client(tmp_path,tmp_path/'other') as c:
        assert c.post(URL,json=BODY,headers=HEAD).status_code==404
        assert c.get('/experiments/results').json()['records']==[]

def test_revision_conflict_and_clear(tmp_path):
    with client(tmp_path,fixture(tmp_path)) as c:
        snapshot(c); assert c.post(URL,json=BODY,headers=HEAD).status_code==200
        assert c.post(URL,json=BODY,headers=HEAD).status_code==409
        res=c.post(URL,json=dict(BODY,revision=1,note='',label='unreviewed'),headers=HEAD)
        assert res.json()['revision']==2 and res.json()['note']==''

def test_bounded_notes_and_origin(tmp_path):
    with client(tmp_path,fixture(tmp_path)) as c:
        snapshot(c)
        assert c.post(URL,json=BODY).status_code==403
        assert c.post(URL,json=BODY,headers={**HEAD,'Origin':'https://foreign.invalid'}).status_code==403
        for change in ({'note':'x'*1001},{'label':'scientifically_valid'},{'run_id':'../outside'},{'revision':True},{'extra':'path'}):
            assert c.post(URL,json=dict(BODY,**change),headers=HEAD).status_code==422
        assert c.post(URL,content='x'*17000,headers={**HEAD,'Content-Type':'application/json'}).status_code==400
        assert c.get('/experiments/results').json()['records'][0]['administrative_review'] is None
