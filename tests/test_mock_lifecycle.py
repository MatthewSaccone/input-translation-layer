"""Lifecycle regression tests using metadata-only synthetic fixtures."""
from concurrent.futures import ThreadPoolExecutor
import sqlite3
from fastapi.testclient import TestClient
import pytest
from core.review_storage import SQLiteReviewStore, _SCHEMA
from core.review_jobs import ReviewJob, ReviewJobService
from core.review_api import create_app

BASE = 'http://127.0.0.1:8765'
HEADERS = {'X-Review-Mode': 'mock', 'Origin': BASE}
JID = 'a' * 32

def queued(store, jid=JID):
    store.insert_job(ReviewJob(jid, 'queued_mock', events=['submitted', 'queued_mock']))
    return jid


def test_cancel_is_terminal_and_persistent(tmp_path):
    path = tmp_path / 'jobs.sqlite3'
    store = SQLiteReviewStore(path)
    service = ReviewJobService(store=store)
    queued(store)
    job = service.cancel_mock(JID)
    assert job.status == 'cancelled_mock' and job.result is None and not job.execution_ready
    assert job.events == ['submitted', 'queued_mock', 'cancelled_mock']
    reopened = ReviewJobService(store=SQLiteReviewStore(path))
    assert reopened.get(JID) == job
    for action in (reopened.cancel_mock, reopened.run_mock):
        with pytest.raises(ValueError): action(JID)


def test_completion_and_cancellation_race(tmp_path):
    store = SQLiteReviewStore(tmp_path / 'jobs.sqlite3')
    queued(store)
    def transition(action):
        try: return action(JID).status
        except ValueError: return 'conflict'
    service = ReviewJobService(store=store)
    with ThreadPoolExecutor(max_workers=2) as pool:
        outcomes = list(pool.map(transition, (service.cancel_mock, service.run_mock)))
    assert outcomes.count('conflict') == 1
    job = service.get(JID)
    assert job.status in ('completed_mock', 'cancelled_mock')
    assert (job.result is None) == (job.status == 'cancelled_mock')
    assert job.events[-1] == job.status


def test_v1_migration_preserves_links_results_and_timestamps(tmp_path):
    path = tmp_path / 'legacy.sqlite3'
    legacy_schema = _SCHEMA.replace(", 'cancelled_mock'", '').replace(",'cancelled_mock'", '')
    with sqlite3.connect(path) as db:
        db.executescript(legacy_schema)
        db.execute('PRAGMA user_version=1')
        db.executescript('''CREATE TABLE conversations (id TEXT PRIMARY KEY, revision INTEGER, title TEXT, updated_at TEXT);
            CREATE TABLE conversation_turns (conversation_id TEXT REFERENCES conversations(id), revision INTEGER, job_id TEXT REFERENCES jobs(job_id), PRIMARY KEY(conversation_id, revision));
            INSERT INTO conversations VALUES ('fixture-conversation', 1, 'fixture', '2026-01-01');''')
        db.execute("INSERT INTO jobs(job_id,status,issues,warnings,created_at,updated_at) VALUES (?, 'completed_mock','[]','[]','2026-01-01T00:00:00.000Z','2026-01-01T00:01:00.000Z')", (JID,))
        db.executemany('INSERT INTO job_events VALUES (?,?,?)', [(JID,i,s) for i,s in enumerate(('submitted','queued_mock','running_mock','completed_mock'))])
        db.execute("INSERT INTO results VALUES (?, 'synthetic_review', 0, 'legacy synthetic fixture')", (JID,))
        db.execute("INSERT INTO conversation_turns VALUES ('fixture-conversation', 1, ?)", (JID,))
    store = SQLiteReviewStore(path)
    timeline = store.job_timeline(JID)
    assert timeline['origin'] == {'conversation_id':'fixture-conversation','revision':1}
    assert timeline['events'][2]['recorded_at'] is None
    assert timeline['events'][-1]['recorded_at'] == '2026-01-01T00:01:00.000Z'
    assert store.get_job(JID).result['message'] == 'legacy synthetic fixture'
    other = queued(store, 'b'*32)
    assert store.cancel_mock(other).status == 'cancelled_mock'
    with sqlite3.connect(path) as db:
        assert db.execute('PRAGMA user_version').fetchone()[0] == 2
        assert db.execute('PRAGMA foreign_key_check').fetchall() == []
    assert SQLiteReviewStore(path).get_job(other).status == 'cancelled_mock'


def test_cancel_api_guards_and_history(tmp_path):
    path = tmp_path / 'api.sqlite3'
    queued(SQLiteReviewStore(path))
    with TestClient(create_app(path), base_url=BASE) as c:
        route = f'/jobs/{JID}/cancel-mock'
        assert c.post(route).status_code == 403
        assert c.post(route, headers={**HEADERS,'Origin':'https://example.invalid'}).status_code == 403
        assert c.post(route, headers=HEADERS, json={}).status_code == 400
        assert c.post(route, headers=HEADERS).json()['status'] == 'cancelled_mock'
        assert c.post(route, headers=HEADERS).status_code == 409
        assert c.post(f'/jobs/{JID}/complete-mock', headers=HEADERS).status_code == 409
        timeline = c.get(f'/jobs/{JID}/timeline').json()
        assert timeline['origin'] is None and timeline['scientific_output'] is False
        assert timeline['events'][-1]['status'] == 'cancelled_mock'
        assert c.get('/experiments/activity').json()['records'][0]['status'] == 'cancelled_mock'
        assert c.get('/jobs/'+'b'*32+'/timeline').status_code == 404
        assert c.post('/jobs/'+'b'*32+'/cancel-mock', headers=HEADERS).status_code == 404


def test_cancellation_rolls_back_if_event_write_fails(tmp_path):
    store = SQLiteReviewStore(tmp_path / 'jobs.sqlite3')
    queued(store)
    with store._connection(write=True) as db:
        db.execute("CREATE TRIGGER fail_cancel BEFORE INSERT ON job_events WHEN NEW.status='cancelled_mock' BEGIN SELECT RAISE(ABORT,'fixture failure'); END")
    with pytest.raises(sqlite3.IntegrityError): store.cancel_mock(JID)
    assert store.get_job(JID).status == 'queued_mock'
    assert store.get_job(JID).events == ['submitted','queued_mock']
