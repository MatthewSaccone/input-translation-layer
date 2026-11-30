"""Offline API integration checks; all records are synthetic review metadata."""
from concurrent.futures import ThreadPoolExecutor
import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from core.review_api import create_app

BASE = "http://127.0.0.1:8765"
HEADERS = {"X-Review-Mode": "mock"}
ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture
def setup(tmp_path):
    db = tmp_path / "review.sqlite3"
    # Use the existing offline synthetic demo, not a caller-supplied preview.
    import json
    raw = subprocess.check_output([sys.executable, str(ROOT / "run_review_demo.py"),
                                   "--database", str(db), "--queue-only"], cwd=ROOT)
    job_id = json.loads(raw)["job_id"]
    with TestClient(create_app(db), base_url=BASE) as client:
        yield client, job_id, db


def test_health_and_schema(setup):
    client, _, _ = setup
    assert client.get("/health").json() == {"status": "ok", "mode": "mock_review", "execution_ready": False}
    assert client.get("/openapi.json").status_code == 200
    assert client.get("/docs").status_code == 404


def test_lists(setup):
    client, job_id, _ = setup
    assert [j["job_id"] for j in client.get("/jobs").json()] == [job_id]
    assert len(client.get("/resources").json()) == 1


def test_queued_job(setup):
    client, job_id, _ = setup
    response = client.get(f"/jobs/{job_id}")
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["status"] == "queued_mock"
    assert client.get(f"/jobs/{job_id}/events").json()["events"] == ["submitted", "queued_mock"]
    assert client.get(f"/jobs/{job_id}/results").json()["result"] is None


def test_complete_and_persist(setup):
    client, job_id, db = setup
    result = client.post(f"/jobs/{job_id}/complete-mock", headers=HEADERS)
    assert result.status_code == 200
    assert result.json()["status"] == "completed_mock"
    assert result.json()["execution_ready"] is False
    with TestClient(create_app(db), base_url=BASE) as restarted:
        assert restarted.get(f"/jobs/{job_id}").json() == result.json()
        assert restarted.get(f"/jobs/{job_id}/events").json()["events"] == ["submitted", "queued_mock", "running_mock", "completed_mock"]
        assert restarted.get(f"/jobs/{job_id}/results").json()["result"]["scientific_output"] is False


def test_duplicate_completion(setup):
    client, job_id, _ = setup
    path = f"/jobs/{job_id}/complete-mock"
    assert client.post(path, headers=HEADERS).status_code == 200
    assert client.post(path, headers=HEADERS).status_code == 409


@pytest.mark.parametrize("suffix", ["", "/events", "/results", "/complete-mock"])
def test_missing_job(setup, suffix):
    client, _, _ = setup
    path = "/jobs/" + "0" * 32 + suffix
    response = client.post(path, headers=HEADERS) if suffix == "/complete-mock" else client.get(path)
    assert response.status_code == 404


def test_host_origin_and_explicit_mode(setup):
    client, job_id, _ = setup
    path = f"/jobs/{job_id}/complete-mock"
    assert client.get("/jobs", headers={"Host": "example.invalid"}).status_code == 400
    assert client.get("/jobs", headers={"Origin": "https://example.invalid"}).status_code == 403
    assert client.post(path).status_code == 403
    assert client.post(path, headers=HEADERS, json={"run": True}).status_code == 400
    assert client.get(f"/jobs/{job_id}").json()["status"] == "queued_mock"
    assert client.post(path, headers={**HEADERS, "Origin": BASE}).status_code == 200


def test_no_native_or_request_intake_endpoints(setup):
    client, _, _ = setup
    assert client.post("/jobs", headers=HEADERS).status_code == 405
    assert client.post("/translate", headers=HEADERS).status_code == 404
    assert client.post("/resources", headers=HEADERS).status_code == 405


def test_concurrent_completion(setup):
    _, job_id, db = setup
    def complete():
        with TestClient(create_app(db), base_url=BASE) as client:
            return client.post(f"/jobs/{job_id}/complete-mock", headers=HEADERS).status_code
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: complete(), range(2))) == [200, 409]
