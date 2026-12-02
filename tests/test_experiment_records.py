import shutil
from pathlib import Path
from fastapi.testclient import TestClient
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle
from core import standalone_runs

RUN = '20261202T202121_712999Z'
BASE = '/experiments/standalone'
HEADERS = {'X-Review-Mode': 'inventory'}


def client(db, root):
    return TestClient(create_app(db, rl_diffusion_bundle=RlDiffusionBundle(root)),
                      base_url='http://127.0.0.1:8765')


def make_run(root, run=RUN):
    folder = root / 'generated' / run
    folder.mkdir(parents=True)
    for name in standalone_runs.ARTIFACT_NAMES:
        (folder / name).write_bytes(b'not scientific data')
    return folder


def test_explicit_save_and_restart(tmp_path):
    root = tmp_path / 'source'
    db = tmp_path / 'review.sqlite'
    folder = make_run(root)
    with client(db, root) as c:
        assert c.get(BASE).json()['records'] == []
        assert c.get('/integrations/rl-diffusion/runs').json()['runs']
        assert c.get(BASE).json()['records'] == []
        assert c.post(BASE+'/snapshot', headers=HEADERS).json()['saved_count'] == 1
        first = c.get(BASE).json()['records'][0]
        assert first['artifact_count'] == 5
        assert first['first_observed_at'] == first['last_observed_at']
        assert c.get('/jobs').json() == []
    shutil.rmtree(folder)
    with client(db, root) as c:
        assert c.get('/integrations/rl-diffusion/runs').json()['runs'] == []
        data = c.get(BASE).json()
        assert data['records'] == [first]
        assert data['scientific_validation'] == 'not_assessed'
        assert data['execution_enabled'] is False
        assert c.post(BASE+'/snapshot', headers=HEADERS).json()['saved_count'] == 0
        assert c.get(BASE).json()['records'] == [first]


def test_upsert_refresh_preserves_first_observation(tmp_path):
    folder = make_run(tmp_path / 'source')
    with client(tmp_path/'review.sqlite', folder.parent.parent) as c:
        c.post(BASE+'/snapshot', headers=HEADERS)
        before = c.get(BASE).json()['records'][0]
        (folder/'samples.json').unlink()
        c.post(BASE+'/snapshot', headers=HEADERS)
        records = c.get(BASE).json()['records']
        assert len(records) == 1
        after = records[0]
        assert after['first_observed_at'] == before['first_observed_at']
        assert after['last_observed_at'] >= before['last_observed_at']
        assert after['artifact_count'] == 4
        assert after['inventory_status'] == 'incomplete_inventory'


def test_source_scope_and_unconfigured(tmp_path):
    db = tmp_path/'review.sqlite'
    for name in ('source1','source2'):
        make_run(tmp_path/name)
    with client(db, tmp_path/'source1') as c:
        c.post(BASE+'/snapshot', headers=HEADERS)
        assert c.get(BASE).json()['records']
    with client(db, tmp_path/'source2') as c:
        assert c.get(BASE).json()['records'] == []
    with client(db, None) as c:
        assert c.get(BASE).json()['status'] == 'not_configured'
        assert c.post(BASE+'/snapshot', headers=HEADERS).json()['saved_count'] == 0


def test_unavailable_scan_does_not_erase_records(tmp_path):
    root = tmp_path/'source'; make_run(root)
    with client(tmp_path/'review.sqlite',root) as c:
        c.post(BASE+'/snapshot', headers=HEADERS)
        before = c.get(BASE).json()['records']
        shutil.rmtree(root)
        assert c.post(BASE+'/snapshot',headers=HEADERS).json()['status'] == 'directory_unavailable'
        assert c.get(BASE).json()['records'] == before


def test_explicit_mode_and_no_client_supplied_data(tmp_path):
    root=tmp_path/'source';make_run(root)
    with client(tmp_path/'review.sqlite',root) as c:
        assert c.post(BASE+'/snapshot').status_code == 403
        assert c.post(BASE+'/snapshot',headers={'X-Review-Mode':'mock'}).status_code == 403
        assert c.post(BASE+'/snapshot',headers={**HEADERS,'Origin':'https://example.invalid'}).status_code == 403
        assert c.post(BASE+'/snapshot',headers=HEADERS,json={'directory':'elsewhere'}).status_code == 400
        assert c.get(BASE).json()['records'] == []
        assert c.post('/conversations',headers=HEADERS).status_code == 403
        assert c.post(BASE+'/snapshot',headers=HEADERS).status_code == 200
        assert str(root) not in c.get(BASE).text
        assert 'source_key' not in c.get(BASE).text
        assert c.get(BASE+'/'+RUN+'/samples.json').status_code == 404


def test_metadata_only_and_scan_limit(tmp_path,monkeypatch):
    root=tmp_path/'source';make_run(root)
    with client(tmp_path/'review.sqlite',root) as c:
        with monkeypatch.context() as patch:
            def deny(*args,**kwargs):
                raise AssertionError('No artifact contents should be read')
            patch.setattr(Path,'open',deny)
            assert c.post(BASE+'/snapshot',headers=HEADERS).json()['saved_count'] == 1
        before=c.get(BASE).json()['records']
        monkeypatch.setattr(standalone_runs,'MAX_ENTRIES',0)
        assert c.post(BASE+'/snapshot',headers=HEADERS).json()['status']=='scan_limit_exceeded'
        assert c.get(BASE).json()['records']==before


def test_saved_listing_bounded(tmp_path,monkeypatch):
    root=tmp_path/'source';make_run(root);make_run(root,'20261203T202121_712999Z')
    with client(tmp_path/'review.sqlite',root) as c:
        assert c.post(BASE+'/snapshot',headers=HEADERS).json()['saved_count']==2
        monkeypatch.setattr('core.experiment_records.LIMIT',1)
        data=c.get(BASE).json()
        assert data['truncated'] and len(data['records'])==1
        assert data['records'][0]['run_id'].startswith('20261203')
