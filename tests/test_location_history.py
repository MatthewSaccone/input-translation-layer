import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from core.integration_manager import resolve_directory, load_declarations, package_catalog
from core.location_preferences import set_preference, load_preferences
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.standalone_runs import ARTIFACT_NAMES
import launch_local

BASE = Path(__file__).resolve().parents[1]
RUN = '20261202T202121_712999Z'


def project(tmp_path):
    root = tmp_path/'app'
    (root/'integrations').mkdir(parents=True)
    (root/'integrations/manifest.json').write_bytes((BASE/'integrations/manifest.json').read_bytes())
    return root


def test_preferences_persist_and_auto_restores_legacy(tmp_path):
    root = project(tmp_path)
    old = root.parent/'a_undergraduate'; old.mkdir()
    new = root/'algorithms/rl_diffusion'; new.mkdir(parents=True)
    set_preference(root, 'rl_diffusion', 'managed_local')
    assert resolve_directory(root, 'rl_diffusion') == (new, 'managed_local')
    args = launch_local.commands(root, 'python', 'node')[0]
    assert args[args.index('--rl-diffusion-dir')+1] == str(new)
    assert package_catalog(root, load_declarations(root))[1]['location_preference'] == 'managed_local'
    assert resolve_directory(root, 'rl_diffusion', old) == (old, 'operator_selected')
    set_preference(root, 'rl_diffusion', 'auto')
    assert load_preferences(root) == {}
    assert resolve_directory(root, 'rl_diffusion') == (old, 'legacy_existing')


def test_explicit_missing_location_does_not_silently_fallback(tmp_path):
    root = project(tmp_path)
    (root.parent/'a_undergraduate').mkdir()
    set_preference(root, 'rl_diffusion', 'managed_local')
    row = package_catalog(root, load_declarations(root))[1]
    assert row['directory_status'] == 'directory_unavailable'
    assert row['location_mode'] == 'managed_local'


@pytest.mark.parametrize('aid,mode',[('unknown','auto'),('../escape','managed_local'),('rl_diffusion','download')])
def test_invalid_selection(tmp_path, aid, mode):
    root = project(tmp_path)
    with pytest.raises(ValueError): set_preference(root, aid, mode)
    assert not (root/'data').exists()


def test_invalid_preference_file(tmp_path):
    root = project(tmp_path); (root/'data').mkdir()
    (root/'data/package-locations.json').write_text(json.dumps({'schema_version':'1.0','locations':{'rl_diffusion':'../other'}}))
    with pytest.raises(ValueError): resolve_directory(root,'rl_diffusion')


def test_history_preserves_scope_and_notes_on_location_switch(tmp_path):
    root = project(tmp_path)
    old = root.parent/'a_undergraduate'; new = root/'algorithms/rl_diffusion'
    for d in (old, new):
        run = d/'generated'/RUN; run.mkdir(parents=True)
        for name in ARTIFACT_NAMES: (run/name).write_bytes(b'non-scientific fixture')
    db = root/'data/review-jobs.sqlite3'
    def client(directory):
        return TestClient(create_app(db, rl_diffusion_bundle=RlDiffusionBundle(directory)),base_url='http://127.0.0.1:8765')
    with client(old) as c:
        assert c.post('/experiments/standalone/snapshot',headers={'X-Review-Mode':'inventory'}).json()['saved_count']==1
        saved = c.post('/experiments/review-notes',headers={'X-Review-Mode':'notes'},json={'run_id':RUN,'revision':0,'label':'metadata_reviewed','note':'Original administrative note'}).json()
        assert saved['revision']==1
        assert not c.get('/experiments/results').json()['previous_locations']['collections']
    set_preference(root,'rl_diffusion','managed_local')
    with client(resolve_directory(root,'rl_diffusion')[0]) as c:
        view=c.get('/experiments/results').json()
        assert view['records'][0]['administrative_review'] is None
        h=view['previous_locations']; rec=h['collections'][0]['records'][0]
        assert h['read_only'] and not h['execution_enabled']
        assert rec['run_id']==RUN and rec['current_inventory'] is None
        assert rec['administrative_review']['note']=='Original administrative note'
        assert str(old) not in json.dumps(h) and 'source_key' not in json.dumps(h)
        assert c.post('/experiments/review-notes',headers={'X-Review-Mode':'notes'},json={'run_id':RUN,'revision':1,'label':'follow_up','note':'Wrong scope'}).status_code==404
        c.post('/experiments/standalone/snapshot',headers={'X-Review-Mode':'inventory'})
        assert c.get('/experiments/results').json()['records'][0]['administrative_review'] is None
    with client(old) as c:
        view=c.get('/experiments/results').json()
        assert view['records'][0]['administrative_review']['revision']==1
        assert view['previous_locations']['collections'][0]['records'][0]['administrative_review'] is None


def test_redirected_preference_directory_is_rejected(tmp_path):
    root = project(tmp_path); outside = tmp_path/'outside'; outside.mkdir()
    try:
        (root/'data').symlink_to(outside, target_is_directory=True)
    except OSError:
        pytest.skip('Directory links unavailable')
    with pytest.raises(ValueError): set_preference(root, 'rl_diffusion', 'managed_local')
    assert not (outside/'package-locations.json').exists()


def test_historical_metadata_is_bounded_when_no_current_source(tmp_path):
    from core.review_storage import SQLiteReviewStore
    from core.experiment_records import ExperimentRecords
    from core.experiment_reviews import ExperimentReviews
    from core.historical_observations import previous_observations
    store=SQLiteReviewStore(tmp_path/'db.sqlite')
    records=ExperimentRecords(store,None); ExperimentReviews(records)
    with store._connection(write=True) as db:
        for i in range(51):
            rid=f'20261202T202121_{i:06d}Z'
            data={'run_id':rid,'directory_timestamp_utc':'2026-12-02T20:21:21+00:00','inventory_status':'fixture','artifact_count':0,'expected_count':5,'total_bytes':0,'artifacts':[]}
            db.execute('INSERT INTO standalone_experiment_records VALUES (?,?,?,?,?)',('fixture-source',rid,'first','last',json.dumps(data)))
    view=previous_observations(records)
    assert view['truncated'] is True and len(view['collections'][0]['records'])==50
    assert 'fixture-source' not in json.dumps(view)
