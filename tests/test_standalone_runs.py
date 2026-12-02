from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from core import standalone_runs as mod
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.review_api import create_app

RUN = '20261202T202121_712999Z'


def make_run(tmp_path, name=RUN):
    p = tmp_path/'generated'/name
    p.mkdir(parents=True)
    return p


def test_unconfigured_and_empty(tmp_path):
    assert mod.inventory(None)['status'] == 'not_configured'
    assert mod.inventory(tmp_path/'missing')['status'] == 'directory_unavailable'
    assert mod.inventory(tmp_path)['status'] == 'no_runs_directory'
    (tmp_path/'generated').mkdir()
    assert mod.inventory(tmp_path)['runs'] == []


def test_metadata_only_exact_inventory(tmp_path, monkeypatch):
    run = make_run(tmp_path)
    for name in mod.ARTIFACT_NAMES:
        (run/name).write_bytes(b'fixture-not-scientific-data')
    (run/'private.txt').write_text('secret fixture')
    def reject_read(*args, **kwargs):
        raise AssertionError('File content must never be opened')
    monkeypatch.setattr(Path, 'open', reject_read)
    result = mod.inventory(tmp_path)
    record = result['runs'][0]
    assert record['run_id'] == RUN
    assert record['directory_timestamp_utc'] == '2026-12-02T20:21:21.712999+00:00'
    assert record['artifact_count'] == 5 and record['total_bytes'] == 5*27
    assert record['inventory_status'] == 'all_expected_files_present'
    assert 'private.txt' not in str(result) and str(tmp_path) not in str(result)
    assert result['scientific_validation'] == 'not_assessed' and not result['execution_enabled']


def test_incomplete_and_unrelated_directories(tmp_path):
    run = make_run(tmp_path)
    (run/'samples.json').touch()
    (run/'samples.xyz').mkdir()
    make_run(tmp_path, 'invalid')
    make_run(tmp_path, '20261302T202121_712999Z')
    result = mod.inventory(tmp_path)
    assert len(result['runs']) == 1
    record = result['runs'][0]
    assert record['inventory_status'] == 'incomplete_inventory'
    assert record['artifact_count'] == 0
    assert {a['name']:a['status'] for a in record['artifacts']}['samples.json'] == 'empty'
    assert {a['name']:a['status'] for a in record['artifacts']}['samples.xyz'] == 'unavailable'


def test_links_rejected(tmp_path):
    run = make_run(tmp_path)
    target = tmp_path/'outside.txt'; target.write_bytes(b'outside')
    try:
        (run/'samples.json').symlink_to(target)
        (run.parent/'20261203T202121_712999Z').symlink_to(run, target_is_directory=True)
    except OSError:
        pytest.skip('Symlink creation unavailable')
    result = mod.inventory(tmp_path)
    assert len(result['runs']) == 1
    assert result['runs'][0]['artifact_count'] == 0


def test_generated_directory_link_rejected(tmp_path):
    outside = tmp_path/'other'; outside.mkdir()
    try:
        (tmp_path/'generated').symlink_to(outside, target_is_directory=True)
    except OSError:
        pytest.skip('Symlink creation unavailable')
    assert mod.inventory(tmp_path)['status'] == 'directory_unavailable'


def test_sorted_and_bounded(tmp_path, monkeypatch):
    make_run(tmp_path)
    make_run(tmp_path,'20261203T202121_712999Z')
    monkeypatch.setattr(mod,'MAX_RUNS',1)
    result = mod.inventory(tmp_path)
    assert result['truncated'] and result['runs'][0]['run_id'].startswith('20261203')
    monkeypatch.setattr(mod,'MAX_ENTRIES',1)
    result = mod.inventory(tmp_path)
    assert result['status'] == 'scan_limit_exceeded' and not result['runs']


def test_fixed_read_only_api(tmp_path):
    make_run(tmp_path)
    with TestClient(create_app(tmp_path/'jobs.sqlite',rl_diffusion_bundle=RlDiffusionBundle(tmp_path)),base_url='http://127.0.0.1:8765') as c:
        path = '/integrations/rl-diffusion/runs'
        r = c.get(path)
        assert r.status_code == 200 and r.json()['runs'][0]['run_id'] == RUN
        assert str(tmp_path) not in r.text
        assert c.post(path,headers={'X-Review-Mode':'mock'}).status_code == 405
        assert c.get(path,headers={'Origin':'https://example.invalid'}).status_code == 403
        assert c.get(path+'/'+RUN+'/samples.json').status_code == 404
        assert c.get('/jobs').json() == []
