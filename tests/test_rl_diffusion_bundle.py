"""Inventory tests use synthetic files; never import or execute research code."""
from hashlib import sha256
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from core import rl_diffusion_bundle as mod
from core.review_api import create_app


@pytest.fixture
def bundle(tmp_path, monkeypatch):
    root = tmp_path / 'demo'
    (root / 'model').mkdir(parents=True)
    files = {'generate.py': b'raise RuntimeError("must not execute")', 'model/weights': b'not real weights'}
    for name, data in files.items():
        (root / name).write_bytes(data)
    monkeypatch.setattr(mod, 'MANIFEST', {name: (len(data), sha256(data).hexdigest()) for name,data in files.items()})
    return root


def test_unconfigured_and_missing(bundle):
    assert mod.RlDiffusionBundle().status()['status'] == 'not_configured'
    r = mod.RlDiffusionBundle(bundle/'absent').status()
    assert r['status'] == 'directory_unavailable' and r['unavailable_count'] == 2


def test_verified_does_not_execute(bundle):
    r = mod.RlDiffusionBundle(bundle).status()
    assert r['status'] == 'bundle_verified' and r['verified_count'] == 2
    assert r['native_ready'] is None and not r['execution_enabled']
    assert not r['private_environment_present']
    p = bundle/'.venv'/'Scripts'/'python.exe'
    p.parent.mkdir(parents=True); p.write_bytes(b'not executable')
    assert mod.RlDiffusionBundle(bundle).status()['private_environment_present']


def test_modified_and_missing(bundle):
    (bundle/'generate.py').unlink()
    p = bundle/'model/weights'; p.write_bytes(b'x' * p.stat().st_size)
    r = mod.RlDiffusionBundle(bundle).status()
    assert r['status'] == 'bundle_incomplete_or_modified'
    assert r['different_count'] == 1 and r['unavailable_count'] == 1


def test_external_symlink_rejected(bundle, tmp_path):
    target = tmp_path/'outside'; target.write_bytes((bundle/'generate.py').read_bytes())
    (bundle/'generate.py').unlink()
    try:
        (bundle/'generate.py').symlink_to(target)
    except OSError:
        pytest.skip('Symlink creation unavailable')
    assert mod.RlDiffusionBundle(bundle).status()['unavailable_count'] == 1


def test_api_read_only_and_no_paths(bundle,tmp_path):
    with TestClient(create_app(tmp_path/'jobs.sqlite',rl_diffusion_bundle=mod.RlDiffusionBundle(bundle)),base_url='http://127.0.0.1:8765') as c:
        r = c.get('/integrations/rl-diffusion/status')
        assert r.json()['status'] == 'bundle_verified'
        assert str(bundle) not in r.text and 'generate.py' not in r.text
        assert c.post('/integrations/rl-diffusion/status',headers={'X-Review-Mode':'mock'}).status_code == 405
        assert c.get('/integrations/rl-diffusion/status',headers={'Origin':'https://example.invalid'}).status_code == 403
        assert c.get('/integrations/mac-amp/status').json()['status'] == 'not_configured'
        assert not c.get('/health').json()['execution_ready']
