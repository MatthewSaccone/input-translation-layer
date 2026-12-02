"""Review-only scope regressions, no scientific imports or model files."""
from fastapi.testclient import TestClient
from core.validator import validate_translation_request, RL_TRAINING_UNSUPPORTED
from core.pipeline import PipelineResult
from core.review_jobs import ReviewJobService, ResourceRegistration
from core.review_api import create_app
from core.review_storage import SQLiteReviewStore
from llm.prompts import DEFAULT_ALGORITHM_SPECS
from llm.interpreter import ExtractedIntent


def training_request():
    return {"schema_version":"1.0", "algorithm_id":"rl_diffusion", "operation":"train",
            "parameters":{}, "inputs":{"training_dataset_ref":"historical_fixture"}, "unresolved":[]}


def test_validator_rejects_legacy_training_shape():
    report = validate_translation_request(training_request())
    assert not report.valid
    assert RL_TRAINING_UNSUPPORTED in report.errors


def test_forged_preview_cannot_submit_training_mock():
    jobs = ReviewJobService()
    jobs.registry.register(ResourceRegistration('historical_fixture', 'rl_diffusion', 'training_dataset_ref'))
    result = jobs.submit(PipelineResult('review_preview_only', training_request(), ()))
    assert result.status == 'blocked'
    assert RL_TRAINING_UNSUPPORTED in result.issues
    assert result.execution_ready is False


def test_catalog_marks_training_recognition_only():
    assert DEFAULT_ALGORITHM_SPECS['rl_diffusion']['operations']['train']['review_supported'] is False


def test_chat_rejects_training_and_preserves_historical_registration(tmp_path):
    class Provider:
        mode = 'local_ollama'
        def extract(self, prompt, specs):
            return ExtractedIntent(algorithm_id='rl_diffusion', operation='train',
                target_organism=None, n_samples=None, save_to_xyz=None, conditioning=None,
                qed_direction=None, sas_direction=None, affinity_direction=None)
    db = tmp_path/'review.sqlite3'
    SQLiteReviewStore(db).register(ResourceRegistration('historical_fixture','rl_diffusion','training_dataset_ref'))
    base = 'http://127.0.0.1:8765'
    headers = {'Origin':base,'X-Review-Mode':'mock'}
    with TestClient(create_app(db, chat_provider=Provider()),base_url=base) as client:
        record = client.post('/conversations',headers=headers).json()
        route = '/conversations/'+record['id']
        response = client.post(route+'/turns',headers=headers,json={
            'revision':record['revision'],'prompt':'Review a training request',
            'resource_refs':['historical_fixture'],'action':'new'})
        assert response.status_code == 200
        updated = response.json()
        assert not updated['turns'][-1]['can_approve']
        assert RL_TRAINING_UNSUPPORTED in str(updated['turns'][-1]['review'])
        assert client.post(route+'/approve',headers=headers,json={'revision':updated['revision']}).status_code == 409
        assert client.get('/jobs').json() == []
    assert SQLiteReviewStore(db).get_resource('historical_fixture') is not None
