from fastapi.testclient import TestClient
from core.review_api import create_app
from core.review_storage import SQLiteReviewStore
from core.review_jobs import ResourceRegistration, ReviewJob
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.mac_amp_connection import MacAmpConnection
from core.validator import SUPPORTED_OPERATIONS, ALLOWED_INPUTS, ALLOWED_PARAMETERS, REQUIRED_INPUTS
from core.standalone_runs import ARTIFACT_NAMES

BASE = 'http://127.0.0.1:8765'
RUN = '20261202T202121_712999Z'
REGISTRY = '/algorithms/registry'
ACTIVITY = '/experiments/activity'


def client(db, root=None, mac=None):
    return TestClient(create_app(db, mac_amp_connection=mac,
                                 rl_diffusion_bundle=RlDiffusionBundle(root)), base_url=BASE)


def queue(store, job_id='a'*32):
    store.insert_job(ReviewJob(job_id=job_id, status='queued_mock', algorithm_id='rl_diffusion',
                               operation='sample', events=['submitted', 'queued_mock']))


def test_registry_uses_contract_and_dynamic_resource_counts(tmp_path):
    db = tmp_path/'review.sqlite'
    store = SQLiteReviewStore(db)
    store.register(ResourceRegistration('private-reference', 'rl_diffusion', 'model_ref'))
    store.register(ResourceRegistration('other-reference', 'mac_amp', 'model_ref'))
    with client(db) as c:
        r = c.get(REGISTRY)
        assert r.status_code == 200 and 'private-reference' not in r.text
        view = r.json()
        assert view['execution_enabled'] is False
        assert {a['algorithm_id'] for a in view['algorithms']} == set(SUPPORTED_OPERATIONS)
        for a in view['algorithms']:
            aid = a['algorithm_id']
            assert a['execution_enabled'] is False and a['resource_compatibility'] == 'not_assessed'
            assert a['runtime_observation']['status'] == 'not_configured'
            assert {x['operation'] for x in a['review_contracts']} == SUPPORTED_OPERATIONS[aid]
            for x in a['review_contracts']:
                key = aid, x['operation']
                assert set(x['allowed_inputs']) == ALLOWED_INPUTS[key]
                assert set(x['required_inputs']) == REQUIRED_INPUTS[key]
                assert set(x['parameters']) == ALLOWED_PARAMETERS[key]
                assert x['resource_metadata_counts'].get('model_ref',0) == int('model_ref' in ALLOWED_INPUTS[key])
        store.register(ResourceRegistration('second-model','rl_diffusion','model_ref'))
        rld = next(a for a in c.get(REGISTRY).json()['algorithms'] if a['algorithm_id']=='rl_diffusion')
        assert next(x for x in rld['review_contracts'] if x['operation']=='sample')['resource_metadata_counts']['model_ref']==2


def test_registry_fresh_observations_never_enable_execution(tmp_path, monkeypatch):
    db = tmp_path/'review.sqlite'; token = 'not-a-real-token'
    monkeypatch.setattr(MacAmpConnection,'status',lambda self: {'status':'connected','native_ready':True,'preview':False,'missing_count':0,'secret':token})
    monkeypatch.setattr(RlDiffusionBundle,'status',lambda self: {'status':'bundle_verified','native_ready':None,'private_environment_present':True,'verified_count':15,'expected_count':15,'different_count':0,'unavailable_count':0,'path':str(tmp_path)})
    with client(db, tmp_path, MacAmpConnection(token=token)) as c:
        r = c.get(REGISTRY); assert r.status_code == 200
        assert token not in r.text and str(tmp_path) not in r.text
        a,b = r.json()['algorithms']
        assert a['runtime_observation']['native_ready'] is True
        assert b['runtime_observation']['private_environment_present'] is True
        assert all(x['execution_enabled'] is False for x in (a,b))


def test_activity_distinguishes_sources_and_preserves_history(tmp_path):
    db = tmp_path/'review.sqlite'; store = SQLiteReviewStore(db); queue(store)
    root = tmp_path/'source'; run = root/'generated'/RUN; run.mkdir(parents=True)
    for name in ARTIFACT_NAMES: (run/name).write_bytes(b'fixture')
    with client(db, root) as c:
        data = c.get(ACTIVITY).json(); assert len(data['records'])==2
        rows = {r['kind']:r for r in data['records']}
        m,s = rows['mock_review'],rows['standalone_observation']
        assert m['status']=='queued_mock' and m['scientific_output'] is False
        assert m['artifact_count'] is None and m['timestamp_kind']=='job_updated_at'
        assert s['status']=='observed_in_current_scan' and s['scientific_output'] is None
        assert s['artifact_count']==5 and s['timestamp_kind']=='directory_timestamp_utc'
        assert c.get('/experiments/standalone').json()['records']==[]
        c.post('/experiments/standalone/snapshot',headers={'X-Review-Mode':'inventory'})
        c.post('/jobs/'+'a'*32+'/complete-mock',headers={'X-Review-Mode':'mock'})
        from shutil import rmtree
        rmtree(run)
    with client(db, root) as c:
        rows={r['kind']:r for r in c.get(ACTIVITY).json()['records']}
        assert rows['mock_review']['status']=='completed_mock'
        assert rows['standalone_observation']['status']=='not_observed_in_current_scan'
        assert rows['standalone_observation']['artifact_observation']=='saved_observation'
    with client(db, tmp_path/'other') as c:
        assert [r['kind'] for r in c.get(ACTIVITY).json()['records']]==['mock_review']


def test_activity_bounds_and_order(tmp_path, monkeypatch):
    db=tmp_path/'review.sqlite'; store=SQLiteReviewStore(db)
    queue(store,'a'*32); queue(store,'b'*32)
    with store._connection(write=True) as conn:
        conn.execute('UPDATE jobs SET updated_at=? WHERE job_id=?',('2026-12-02T12:00:00Z','a'*32))
        conn.execute('UPDATE jobs SET updated_at=? WHERE job_id=?',('2026-12-02T13:00:00Z','b'*32))
    monkeypatch.setattr('core.unified_activity.MOCK_LIMIT',1)
    with client(db) as c:
        data=c.get(ACTIVITY).json()
        assert data['mock_truncated'] is True
        assert len(data['records'])==1 and data['records'][0]['source_id']=='b'*32
        assert data['standalone_live_status']=='not_configured'


def test_new_routes_read_only_and_loopback(tmp_path):
    with client(tmp_path/'review.sqlite') as c:
        for path in (REGISTRY,ACTIVITY):
            assert c.get(path).status_code==200
            assert c.get(path).headers['Cache-Control']=='no-store'
            assert c.get(path,headers={'Origin':'https://foreign.invalid'}).status_code==403
            assert c.post(path,headers={'X-Review-Mode':'mock'}).status_code==405
            assert c.get(path+'/launch').status_code==404
