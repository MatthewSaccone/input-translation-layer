"""Persistent mock-review regression tests; no external services or files."""
from concurrent.futures import ThreadPoolExecutor
import sqlite3

import pytest

from core.review_jobs import ResourceRegistration, ReviewJobService
from core.review_storage import SQLiteReviewStore
from tests.test_review_jobs import preview


@pytest.fixture
def database(tmp_path):
    return tmp_path / 'nested' / 'review.sqlite3'


def open_service(database):
    return ReviewJobService(store=SQLiteReviewStore(database))


def registered_service(database):
    service = open_service(database)
    service.registry.register(ResourceRegistration('fixture', 'rl_diffusion', 'model_ref'))
    return service


def test_completed_job_survives_reopening(database):
    service = registered_service(database)
    queued = service.submit(preview())
    completed = service.run_mock(queued.job_id)
    reopened = open_service(database)
    assert reopened.get(queued.job_id) == completed
    assert reopened.list_jobs() == [completed]
    assert completed.result['scientific_output'] is False
    assert completed.execution_ready is False


def test_queued_job_and_resources_survive_reopening(database):
    queued = registered_service(database).submit(preview())
    reopened = open_service(database)
    assert reopened.get(queued.job_id) == queued
    assert reopened.submit(preview()).status == 'queued_mock'
    assert reopened.run_mock(queued.job_id).status == 'completed_mock'


def test_blocked_job_survives_reopening(database):
    blocked = open_service(database).submit(preview())
    reopened = open_service(database)
    assert reopened.get(blocked.job_id) == blocked
    assert blocked.result is None
    with pytest.raises(ValueError):
        reopened.run_mock(blocked.job_id)


def test_registration_idempotent_and_conflict_persistent(database):
    registered_service(database)
    reopened = registered_service(database)
    with pytest.raises(ValueError):
        reopened.registry.register(ResourceRegistration('fixture', 'other', 'role'))
    store = SQLiteReviewStore(database)
    assert store.list_resources() == [ResourceRegistration('fixture', 'rl_diffusion', 'model_ref')]
    assert store.get_resource('missing') is None


def test_unknown_job_and_empty_history(database):
    service = open_service(database)
    assert service.list_jobs() == []
    with pytest.raises(KeyError):
        service.get('missing')


def test_snapshots_and_duplicates(database):
    service = registered_service(database)
    queued = service.submit(preview())
    queued.events.clear()
    assert service.get(queued.job_id).events == ['submitted', 'queued_mock']
    service.run_mock(queued.job_id)
    with pytest.raises(ValueError):
        open_service(database).run_mock(queued.job_id)


def test_concurrent_completion_only_one_wins(database):
    job_id = registered_service(database).submit(preview()).job_id
    def complete():
        try:
            return open_service(database).run_mock(job_id).status
        except ValueError:
            return 'rejected'
    with ThreadPoolExecutor(max_workers=2) as executor:
        outcomes = list(executor.map(lambda _: complete(), range(2)))
    assert sorted(outcomes) == ['completed_mock', 'rejected']
    job = open_service(database).get(job_id)
    assert job.events == ['submitted', 'queued_mock', 'running_mock', 'completed_mock']


def test_result_failure_rolls_back_completion(database):
    service = registered_service(database)
    queued = service.submit(preview())
    with sqlite3.connect(database) as connection:
        connection.execute('''CREATE TRIGGER fail_result BEFORE INSERT ON results
            BEGIN SELECT RAISE(ABORT, 'simulated failure'); END''')
    with pytest.raises(sqlite3.IntegrityError):
        service.run_mock(queued.job_id)
    assert open_service(database).get(queued.job_id) == queued


def test_store_rejects_non_mock_results(database):
    service = registered_service(database)
    queued = service.submit(preview())
    queued.status = 'completed_mock'
    queued.events += ['running_mock', 'completed_mock']
    queued.result = {'kind': 'other', 'scientific_output': True}
    with pytest.raises(ValueError):
        SQLiteReviewStore(database).complete_mock(queued)
    assert service.get(queued.job_id).status == 'queued_mock'


def test_schema_version_rejects_unsupported_database(database):
    open_service(database)
    with sqlite3.connect(database) as connection:
        assert connection.execute('PRAGMA user_version').fetchone()[0] == 2
        connection.execute('PRAGMA user_version = 99')
    with pytest.raises(ValueError, match='Unsupported'):
        open_service(database)


def test_separate_databases_isolate_records(database, tmp_path):
    registered_service(database).submit(preview())
    assert open_service(tmp_path / 'other.sqlite3').list_jobs() == []
