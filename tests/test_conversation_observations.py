from fastapi.testclient import TestClient
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle

RUN = '20261202T202121_712999Z'
MODE = {'X-Review-Mode': 'reference'}


def client(tmp, source):
    return TestClient(create_app(tmp/'reference.sqlite', rl_diffusion_bundle=RlDiffusionBundle(source)), base_url='http://127.0.0.1:8765')


def fixture(root):
    path = root/'generated'/RUN
    path.mkdir(parents=True)
    (path/'samples.json').write_bytes(b'fixture')
    return path


def saved(c):
    assert c.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'}).json()['saved_count'] == 1
    token = c.get('/experiments/results').json()['records'][0]['saved_reference_token']
    return {'run_id':RUN,'token':token}


def conversation(c):
    return c.post('/conversations',headers={'X-Review-Mode':'mock'}).json()


def test_reference_persists_and_is_frozen(tmp_path):
    source = tmp_path/'source'; path = fixture(source)
    with client(tmp_path,source) as c:
        one, two = conversation(c), conversation(c)
        url = f"/conversations/{one['id']}/observation-references"
        body = saved(c)
        assert c.get(url).json()['records'] == []
        r = c.post(url,json=body,headers=MODE); assert r.status_code == 200
        record = r.json()['records'][0]; assert record['file_count']==1 and record['total_bytes']==7
        assert c.post(url,json=body,headers=MODE).json()==r.json()
        assert c.get(f"/conversations/{two['id']}/observation-references").json()['records']==[]
        assert c.get(f"/conversations/{one['id']}").json()==one
        (path/'samples.json').write_bytes(b'longer fixture')
        changed=saved(c); assert changed!=body
        assert c.post(url,json=body,headers=MODE).status_code==409
        assert c.get(url).json()['records']==[record]
        assert c.get('/jobs').json()==[]
    with client(tmp_path,tmp_path/'unavailable') as c:
        assert c.get(url).json()['records']==[record]
        assert c.post(url,json=body,headers=MODE).status_code==404
        assert 'source_key' not in c.get(url).text and str(source) not in c.get(url).text


def test_source_collision_and_validation(tmp_path):
    root=tmp_path/'first'; fixture(root)
    with client(tmp_path,root) as c:
        url=f"/conversations/{conversation(c)['id']}/observation-references"
        assert c.get('/experiments/results').json()['records'][0]['saved_reference_token'] is None
        body=saved(c)
        assert c.post(url,json=body).status_code==403
        assert c.post(url,json=body,headers={**MODE,'Origin':'https://foreign.invalid'}).status_code==403
        for bad in ({**body,'run_id':'../escape'},{**body,'token':[]},{**body,'path':'ignored'}):
            assert c.post(url,json=bad,headers=MODE).status_code==422
        assert c.post(url,json=body,headers={'X-Review-Mode':'mock'}).status_code==403
        assert c.post('/conversations/'+'f'*32+'/observation-references',json=body,headers=MODE).status_code==404
    root2=tmp_path/'second'; fixture(root2)
    with client(tmp_path,root2) as c:
        second=saved(c); assert second!=body
        assert c.post(url,json=body,headers=MODE).status_code==409
        assert c.get(url).json()['records']==[]
        assert c.post(url,json=second,headers=MODE).status_code==200
