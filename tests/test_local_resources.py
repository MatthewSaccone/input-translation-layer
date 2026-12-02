from hashlib import sha256
from fastapi.testclient import TestClient
import pytest
from core import rl_diffusion_bundle as bundle
from core.review_api import create_app
from core.review_jobs import ResourceRegistration
from core.review_storage import SQLiteReviewStore

BASE = 'http://127.0.0.1:8765'
ROUTE = '/resources/inventory'


def fixtures(tmp_path, monkeypatch):
    mac, rl = tmp_path/'mac', tmp_path/'rl'
    (mac/'mac_amp_app').mkdir(parents=True)
    (mac/'mac_amp_app/server.py').write_text('raise RuntimeError("never execute")')
    (mac/'checkpoints/pretrained').mkdir(parents=True)
    (mac/'checkpoints/pretrained/pytorch_model.bin').write_bytes(b'x'*134)
    (rl/'model').mkdir(parents=True)
    data = b'not a model'
    (rl/'model/config.json').write_bytes(data)
    monkeypatch.setattr(bundle, 'MANIFEST', {'model/config.json': (len(data), sha256(data).hexdigest())})
    return mac, rl


def test_fixed_inventory_separates_metadata_and_files(tmp_path, monkeypatch):
    mac, rl = fixtures(tmp_path, monkeypatch)
    db = tmp_path/'review.sqlite'
    SQLiteReviewStore(db).register(ResourceRegistration('private-reference', 'rl_diffusion', 'model_ref'))
    app = create_app(db, mac_amp_directory=mac, rl_diffusion_bundle=bundle.RlDiffusionBundle(rl))
    with TestClient(app, base_url=BASE) as client:
        response = client.get(ROUTE)
        assert response.status_code == 200
        assert 'private-reference' not in response.text and str(tmp_path) not in response.text
        data = response.json(); a, b = data['packages']
        assert not data['execution_enabled'] and a['resource_compatibility'] == 'not_assessed'
        assert a['files'][1]['status'] == 'matches_lfs_pointer_size'
        assert a['files'][1]['size_bytes'] == 134
        assert b['files'][0]['status'] == 'verified'
        assert b['logical_registrations']['model_ref'] == 1
        (rl/'model/config.json').write_bytes(b'bad')
        assert client.get(ROUTE).json()['packages'][1]['files'][0]['status'] == 'different'
        (mac/'checkpoints/pretrained/pytorch_model.bin').unlink()
        assert client.get(ROUTE).json()['packages'][0]['files'][1]['status'] == 'unavailable'


def test_missing_and_unconfigured_packages(tmp_path):
    with TestClient(create_app(tmp_path/'review.sqlite', mac_amp_directory=tmp_path/'missing'), base_url=BASE) as c:
        a,b = c.get(ROUTE).json()['packages']
        assert a['directory_status']=='directory_unavailable' and b['directory_status']=='not_configured'
        assert all(f['size_bytes'] is None and f['status']=='unavailable' for p in (a,b) for f in p['files'])


def test_external_link_is_not_read(tmp_path, monkeypatch):
    mac, rl = fixtures(tmp_path, monkeypatch)
    outside = tmp_path/'private'; outside.write_bytes(b'private')
    p = rl/'model/config.json'; p.unlink()
    try:
        p.symlink_to(outside)
    except OSError:
        pytest.skip('Symlink creation unavailable')
    with TestClient(create_app(tmp_path/'review.sqlite', mac_amp_directory=mac, rl_diffusion_bundle=bundle.RlDiffusionBundle(rl)),base_url=BASE) as c:
        f=c.get(ROUTE).json()['packages'][1]['files'][0]
        assert f['size_bytes'] is None and f['status']=='unavailable'


def test_operation_scope_is_not_mapping_or_readiness(tmp_path):
    with TestClient(create_app(tmp_path/'review.sqlite'),base_url=BASE) as c:
        records = {r['algorithm_id']:r for r in c.get('/algorithms/registry').json()['algorithms']}
        r=records['rl_diffusion']['native_scope']
        assert not r['native_mapping_available']
        assert {o['review_operation']:o['compatibility'] for o in r['operations']} == {'sample':'conceptual_overlap_mapping_unverified'}
        assert r['unsupported_operations'] == ['train']
        assert [op['operation'] for op in records['rl_diffusion']['review_contracts']] == ['sample']
        assert not records['mac_amp']['native_scope']['native_mapping_available']
        assert not any(a['execution_enabled'] for a in records.values())


def test_inventory_fixed_read_route(tmp_path):
    with TestClient(create_app(tmp_path/'review.sqlite'),base_url=BASE) as c:
        assert c.get(ROUTE).headers['Cache-Control']=='no-store'
        assert c.get(ROUTE, headers={'Origin':'https://foreign.invalid'}).status_code==403
        assert c.post(ROUTE, headers={'X-Review-Mode':'mock'}).status_code==405
        assert c.get(ROUTE+'/file').status_code==404
