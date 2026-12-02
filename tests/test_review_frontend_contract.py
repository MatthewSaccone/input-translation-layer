"""Cross-layer review regressions. All requests and files are synthetic fixtures.

The actual local API response is passed to the existing JS presentation helpers.
This does not start a browser, invoke an LLM, or execute a scientific algorithm.
"""
import json
from pathlib import Path
import shutil
import subprocess

import pytest
from fastapi.testclient import TestClient

from core.chat_preview import EXAMPLES
from core.review_api import create_app
from core.review_jobs import ResourceRegistration
from core.review_storage import SQLiteReviewStore
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.standalone_runs import ARTIFACT_NAMES

BASE = 'http://127.0.0.1:8765'
HEADERS = {'Origin': BASE, 'X-Review-Mode': 'mock'}
ROOT = Path(__file__).resolve().parents[1]
RUN_ID = '20261202T000000_000001Z'


@pytest.fixture
def node():
    path = shutil.which('node')
    if not path:
        pytest.skip('Node.js is required for the cross-layer presentation tests')
    return path


def check_frontend(node, scenario, data):
    result = subprocess.run(
        [node, str(ROOT / 'frontend/tests/support/review-api-contract.mjs'), scenario],
        input=json.dumps(data), encoding='utf-8', capture_output=True,
        cwd=ROOT, timeout=30, check=False,
    )
    assert result.returncode == 0, result.stderr


def test_saved_review_and_frontend_presentation_agree(tmp_path, node):
    db = tmp_path / 'review.sqlite3'
    ref = 'synthetic_metadata_only'
    SQLiteReviewStore(db).register(ResourceRegistration(ref, 'rl_diffusion', 'model_ref'))
    with TestClient(create_app(db), base_url=BASE) as client:
        response = client.post('/conversations', headers=HEADERS)
        assert response.status_code == 200
        initial = response.json()
        route = f'/conversations/{initial["id"]}'
        def submit(record, prompt, refs, action):
            response = client.post(route + '/turns', headers=HEADERS, json={
                'revision': record['revision'], 'prompt': prompt,
                'resource_refs': refs, 'action': action,
            })
            assert response.status_code == 200, response.text
            return response.json()
        incomplete = submit(initial, EXAMPLES[0], [], 'new')
        assert not incomplete['turns'][-1]['can_approve']
        reviewed = submit(incomplete, 'Retry with selected resources', [ref], 'retry')
        assert reviewed['turns'][-1]['can_approve']
        assert reviewed['turns'][-1]['review']['execution_ready'] is False
        assert client.get('/jobs').json() == []
    with TestClient(create_app(db), base_url=BASE) as client:
        saved = client.get(route).json()
        assert saved == reviewed
        assert client.get('/jobs').json() == []
    check_frontend(node, 'conversation', {
        'incomplete': incomplete, 'reviewed': reviewed, 'saved': saved,
    })


def test_observation_api_and_frontend_agree_on_availability(tmp_path, node):
    source = tmp_path / 'synthetic-source'
    run = source / 'generated' / RUN_ID
    run.mkdir(parents=True)
    for name in ARTIFACT_NAMES:
        # Deliberately not real scientific artifacts or decodable images.
        (run / name).write_bytes(b'Non-scientific file inventory fixture')
    db = tmp_path / 'review.sqlite3'
    with TestClient(create_app(db, rl_diffusion_bundle=RlDiffusionBundle(source)), base_url=BASE) as client:
        def observe():
            response = client.get('/experiments/results')
            assert response.status_code == 200
            data = response.json()
            assert data['execution_enabled'] is False
            assert data['scientific_validation'] == 'not_assessed'
            assert str(source) not in response.text
            return data
        complete = observe()
        response = client.post('/experiments/standalone/snapshot', headers={'X-Review-Mode':'inventory'})
        assert response.status_code == 200
        (run / 'molecules_grid.png').write_bytes(b'')
        partial = observe()
        shutil.rmtree(run)
        historical = observe()
        assert client.get('/jobs').json() == []
        assert client.get('/conversations').json() == []
    check_frontend(node, 'observations', {
        'complete': complete, 'partial': partial, 'historical': historical,
    })
