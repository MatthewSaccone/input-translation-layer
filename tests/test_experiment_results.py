from pathlib import Path
from shutil import rmtree
from fastapi.testclient import TestClient
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.standalone_runs import ARTIFACT_NAMES
from core.validator import ALLOWED_PARAMETERS, REQUIRED_INPUTS

RUN = '20261202T202121_712999Z'
BASE = '/experiments/results'
REVIEW = '/integrations/rl-diffusion/interface-review'


def client(tmp_path, root=None):
    return TestClient(create_app(tmp_path / 'review.sqlite',
                                 rl_diffusion_bundle=RlDiffusionBundle(root)),
                      base_url='http://127.0.0.1:8765')


def fixture(root):
    run = root / 'generated' / RUN
    run.mkdir(parents=True)
    for name in ARTIFACT_NAMES:
        (run / name).write_bytes(b'non-scientific fixture')
    return run


def test_normalized_live_and_saved_observations(tmp_path):
    root = tmp_path / 'source'; run = fixture(root)
    with client(tmp_path, root) as c:
        data = c.get(BASE).json(); record = data['records'][0]
        assert data['schema_version'] == '1.0'
        assert record['current_inventory']['artifact_count'] == 5
        assert record['saved_inventory'] is None
        assert record['configuration_status'] == 'not_recorded'
        assert record['execution_status'] == 'not_tracked'
        assert record['scientific_validation'] == 'not_assessed'
        assert data['execution_enabled'] is False
        assert {a['format'] for a in record['current_inventory']['artifacts']} == {'SDF','SMILES','PNG','JSON','XYZ'}
        assert c.get('/experiments/standalone').json()['records'] == []
        c.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'})
        (run / 'samples.json').unlink()
        record = c.get(BASE).json()['records'][0]
        assert record['current_inventory']['artifact_count'] == 4
        assert record['saved_inventory']['artifact_count'] == 5
        assert record['first_observed_at'] and record['last_observed_at']
        assert c.get('/jobs').json() == []
        assert str(root) not in c.get(BASE).text
        assert 'source_key' not in c.get(BASE).text


def test_deleted_and_unavailable_source_distinct(tmp_path):
    root = tmp_path / 'source'; run = fixture(root)
    with client(tmp_path, root) as c:
        c.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'})
        rmtree(run)
        row = c.get(BASE).json()['records'][0]
        assert row['availability'] == 'not_observed_in_current_scan'
        assert row['current_inventory'] is None and row['saved_inventory'] is not None
        rmtree(root)
        row = c.get(BASE).json()['records'][0]
        assert row['availability'] == 'current_availability_unknown'


def test_truncated_scan_does_not_claim_absence(tmp_path, monkeypatch):
    root = tmp_path / 'source'; fixture(root)
    with client(tmp_path, root) as c:
        c.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'})
        monkeypatch.setattr('core.standalone_runs.MAX_RUNS',0)
        data = c.get(BASE).json()
        assert data['truncated'] is True
        assert data['records'][0]['availability'] == 'current_availability_unknown'


def test_unconfigured_and_scope(tmp_path):
    root = tmp_path / 'source'; fixture(root)
    with client(tmp_path, root) as c:
        c.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'})
    with client(tmp_path) as c:
        data = c.get(BASE).json()
        assert data['records'] == [] and data['live_status'] == 'not_configured'
    with client(tmp_path, tmp_path/'other') as c:
        assert c.get(BASE).json()['records'] == []


def test_read_only_and_no_artifact_reads(tmp_path, monkeypatch):
    root = tmp_path / 'source'; fixture(root)
    with client(tmp_path, root) as c:
        def deny(*args, **kwargs):
            raise AssertionError('No file contents should be accessed')
        with monkeypatch.context() as patch:
            patch.setattr(Path,'open',deny)
            assert c.get(BASE).status_code == 200
            assert c.get(REVIEW).status_code == 200
        for route in (BASE, REVIEW):
            assert c.get(route,headers={'Origin':'https://foreign.invalid'}).status_code == 403
            assert c.post(route,headers={'X-Review-Mode':'mock'}).status_code == 405
            assert c.get(route+'/samples.json').status_code == 404


def test_interface_review_reflects_existing_contract(tmp_path):
    with client(tmp_path) as c:
        review = c.get(REVIEW).json()
        assert set(review['review_parameters']) == ALLOWED_PARAMETERS[('rl_diffusion','sample')]
        assert set(review['required_review_inputs']) == REQUIRED_INPUTS[('rl_diffusion','sample')]
        assert review['reference_scope'] == 'standalone_inference_demo'
        assert review['review_operations'] == ['sample']
        assert review['unsupported_operations'][0]['operation'] == 'train'
        assert review['resource_compatibility'] == 'not_assessed'
        assert review['scientific_validation'] == 'not_assessed'
        assert len(review['expected_artifact_names']) == 5
        assert review['native_execution_compatible'] is False
        assert review['execution_enabled'] is False
        assert any(f['status']=='restricted' for f in review['findings'])
