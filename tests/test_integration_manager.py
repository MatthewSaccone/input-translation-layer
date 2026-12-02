import json
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from core.integration_manager import load_declarations, resolve_directory, package_catalog, managed_directory
from core.review_api import create_app
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.standalone_runs import ARTIFACT_NAMES
import launch_local

BASE = Path(__file__).resolve().parents[1]

def project(tmp_path):
    root=tmp_path/'project'; (root/'integrations').mkdir(parents=True)
    (root/'integrations/manifest.json').write_bytes((BASE/'integrations/manifest.json').read_bytes())
    return root

def add(root, item):
    path=root/'integrations/manifest.json'; data=json.loads(path.read_text()); data['packages'].append(item); path.write_text(json.dumps(data))


def test_managed_default_and_legacy_precedence(tmp_path):
    root=project(tmp_path); managed=root/'algorithms/rl_diffusion'
    assert resolve_directory(root,'rl_diffusion')==(managed,'managed_local')
    managed.mkdir(parents=True); legacy=root.parent/'a_undergraduate'; legacy.mkdir()
    assert resolve_directory(root,'rl_diffusion')==(legacy,'legacy_existing')
    assert resolve_directory(root,'rl_diffusion',managed)==(managed,'operator_selected')
    argv=launch_local.commands(root,'python','node')[0]
    assert argv[argv.index('--rl-diffusion-dir')+1]==str(legacy)


def test_catalog_metadata_and_new_declaration(tmp_path):
    root=project(tmp_path); add(root,{'algorithm_id':'fixture_tool','name':'Example fixture','reference_release':'1.0'})
    declarations=load_declarations(root); rows=package_catalog(root,declarations)
    row=rows[-1]; assert row['review_adapter_registered'] is False and row['directory_status']=='directory_unavailable'
    (root/'algorithms/fixture_tool').mkdir(parents=True)
    row=package_catalog(root,declarations)[-1]; assert row['directory_status']=='directory_present' and row['execution_enabled'] is False
    assert str(root) not in json.dumps(rows)


@pytest.mark.parametrize('item',[
 {'algorithm_id':'../escape','name':'X','reference_release':'1'},
 {'algorithm_id':'CON','name':'X','reference_release':'1'},
 {'algorithm_id':'con','name':'X','reference_release':'1'},
 {'algorithm_id':'mac_amp','name':'X','reference_release':'1'},
 {'algorithm_id':'new','name':'X','reference_release':'1','command':'example'},
 {'algorithm_id':'new','name':'X','reference_release':'1','path':'../elsewhere'},
 {'algorithm_id':'new','name':'','reference_release':'1'}])
def test_rejects_invalid_declarations(tmp_path,item):
    root=project(tmp_path); add(root,item)
    with pytest.raises(ValueError): load_declarations(root)


def test_managed_external_link_is_rejected(tmp_path):
    root=project(tmp_path); outside=tmp_path/'outside'; outside.mkdir(); (root/'algorithms').mkdir()
    try: (root/'algorithms/rl_diffusion').symlink_to(outside,target_is_directory=True)
    except OSError: pytest.skip('Directory links unavailable')
    with pytest.raises(ValueError): managed_directory(root,'rl_diffusion')
    assert package_catalog(root,load_declarations(root))[1]['directory_status']=='directory_rejected'


def test_registry_extension_does_not_enable_review_contracts(tmp_path):
    root=project(tmp_path); add(root,{'algorithm_id':'fixture_tool','name':'Example fixture','reference_release':'1.0'})
    with TestClient(create_app(root/'review.sqlite',package_catalog_provider=lambda:package_catalog(root,load_declarations(root))),base_url='http://127.0.0.1:8765') as c:
        data=c.get('/algorithms/registry').json()
        assert len(data['algorithms'])==2 and len(data['registered_packages'])==3
        assert data['registered_packages'][-1]['execution_enabled'] is False
        assert c.post('/algorithms/registry',headers={'X-Review-Mode':'mock'}).status_code==405


def test_upgrade_keeps_legacy_observation_scope(tmp_path):
    root=project(tmp_path); legacy=root.parent/'a_undergraduate'; run=legacy/'generated'/'20261202T202121_712999Z'; run.mkdir(parents=True)
    for name in ARTIFACT_NAMES: (run/name).write_bytes(b'fixture')
    db=root/'review.sqlite'
    with TestClient(create_app(db,rl_diffusion_bundle=RlDiffusionBundle(legacy)),base_url='http://127.0.0.1:8765') as c:
        assert c.post('/experiments/standalone/snapshot',headers={'X-Review-Mode':'inventory'}).json()['saved_count']==1
    (root/'algorithms/rl_diffusion').mkdir(parents=True)
    selected,_=resolve_directory(root,'rl_diffusion')
    with TestClient(create_app(db,rl_diffusion_bundle=RlDiffusionBundle(selected)),base_url='http://127.0.0.1:8765') as c:
        assert len(c.get('/experiments/standalone').json()['records'])==1
