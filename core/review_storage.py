"""Local SQLite persistence for metadata-only, non-executing review jobs.

No resource file contents, raw request payloads, or model outputs are stored.
The synchronous mock transition and its events/result commit atomically.
"""
from __future__ import annotations

from contextlib import contextmanager
import json
from pathlib import Path
import sqlite3
from typing import Iterator

from core.review_jobs import ResourceRegistration, ReviewJob


_SCHEMA = """
CREATE TABLE IF NOT EXISTS resources (
    reference TEXT PRIMARY KEY NOT NULL,
    algorithm_id TEXT NOT NULL,
    input_field TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS jobs (
    job_id TEXT PRIMARY KEY NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('blocked', 'queued_mock', 'completed_mock', 'cancelled_mock')),
    algorithm_id TEXT,
    operation TEXT,
    issues TEXT NOT NULL,
    warnings TEXT NOT NULL,
    execution_ready INTEGER NOT NULL DEFAULT 0 CHECK(execution_ready = 0),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS job_events (
    job_id TEXT NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
    sequence INTEGER NOT NULL CHECK(sequence >= 0),
    status TEXT NOT NULL CHECK(status IN ('submitted','blocked','queued_mock','running_mock','completed_mock','cancelled_mock')),
    PRIMARY KEY(job_id, sequence)
);
CREATE TABLE IF NOT EXISTS results (
    job_id TEXT PRIMARY KEY NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK(kind = 'synthetic_review'),
    scientific_output INTEGER NOT NULL CHECK(scientific_output = 0),
    message TEXT NOT NULL
);
"""

_MOCK_RESULT = {"kind": "synthetic_review", "scientific_output": False,
                "message": "Mock lifecycle completed; no model was invoked."}


class SQLiteReviewStore:
    """A file-backed store; each operation owns and closes its connection."""

    def __init__(self, database_path: str | Path) -> None:
        if str(database_path) == ':memory:' or not str(database_path).strip():
            raise ValueError("A local database file is required")
        self.path = Path(database_path).resolve()
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connection(write=True, foreign_keys=False) as connection:
            version = connection.execute('PRAGMA user_version').fetchone()[0]
            if version not in (0, 1, 2):
                raise ValueError(f"Unsupported review database version: {version}")
            # Avoid executescript's implicit commit: initialize atomically.
            for statement in _SCHEMA.split(';'):
                if statement.strip():
                    connection.execute(statement)
            if version == 1:
                self._migrate_mock_cancellation(connection)
            if connection.execute('PRAGMA foreign_key_check').fetchone() is not None:
                raise ValueError('Review database contains invalid foreign key references')
            connection.execute('PRAGMA user_version = 2')

    @staticmethod
    def _migrate_mock_cancellation(connection: sqlite3.Connection) -> None:
        # Rebuild only the two known tables with expanded CHECK constraints.
        # Foreign keys are disabled before BEGIN, then checked before commit.
        # Other tables (including conversation approvals and results) stay intact.
        for table in ('jobs', 'job_events'):
            if connection.execute("SELECT 1 FROM sqlite_master WHERE tbl_name=? AND type IN ('trigger','index') AND sql IS NOT NULL", (table,)).fetchone():
                raise ValueError('Custom job indexes or triggers require manual migration review')
            ddl = next(part for part in _SCHEMA.split(';')
                       if part.strip().startswith(f'CREATE TABLE IF NOT EXISTS {table} ('))
            connection.execute(ddl.replace(f'IF NOT EXISTS {table} (', f'{table}_v2 (', 1))
            connection.execute(f'INSERT INTO {table}_v2 SELECT * FROM {table} ORDER BY rowid')
        connection.execute('DROP TABLE job_events')
        connection.execute('DROP TABLE jobs')
        connection.execute('ALTER TABLE jobs_v2 RENAME TO jobs')
        connection.execute('ALTER TABLE job_events_v2 RENAME TO job_events')

    @contextmanager
    def _connection(self, *, write: bool = False, foreign_keys: bool = True) -> Iterator[sqlite3.Connection]:
        connection = sqlite3.connect(self.path, timeout=10)
        try:
            connection.row_factory = sqlite3.Row
            connection.execute('PRAGMA foreign_keys = ON' if foreign_keys else 'PRAGMA foreign_keys = OFF')
            connection.execute('BEGIN IMMEDIATE' if write else 'BEGIN')
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()

    def register(self, entry: ResourceRegistration) -> None:
        with self._connection(write=True) as connection:
            row = connection.execute('SELECT * FROM resources WHERE reference = ?',
                                     (entry.reference,)).fetchone()
            if row is not None:
                if (row['algorithm_id'], row['input_field']) != (entry.algorithm_id, entry.input_field):
                    raise ValueError('Resource reference already has different metadata')
                return
            connection.execute('INSERT INTO resources VALUES (?, ?, ?)',
                               (entry.reference, entry.algorithm_id, entry.input_field))

    def get_resource(self, reference: str) -> ResourceRegistration | None:
        with self._connection() as connection:
            row = connection.execute('SELECT * FROM resources WHERE reference = ?',
                                     (reference,)).fetchone()
            return ResourceRegistration(**dict(row)) if row is not None else None

    def list_resources(self) -> list[ResourceRegistration]:
        with self._connection() as connection:
            return [ResourceRegistration(**dict(row)) for row in connection.execute(
                'SELECT * FROM resources ORDER BY reference')]

    def insert_job(self, job: ReviewJob) -> None:
        with self._connection(write=True) as connection:
            self.insert_job_in_transaction(connection, job)

    @staticmethod
    def insert_job_in_transaction(connection: sqlite3.Connection, job: ReviewJob) -> None:
        if (job.execution_ready or job.result is not None or
                job.status not in ('blocked', 'queued_mock') or
                job.events != ['submitted', job.status]):
            raise ValueError('Only new non-executing review jobs may be stored')
        connection.execute('''INSERT INTO jobs
                (job_id, status, algorithm_id, operation, issues, warnings)
                VALUES (?, ?, ?, ?, ?, ?)''',
                (job.job_id, job.status, job.algorithm_id, job.operation,
                 json.dumps(job.issues), json.dumps(job.warnings)))
        connection.executemany('INSERT INTO job_events VALUES (?, ?, ?)',
                               [(job.job_id, i, status) for i, status in enumerate(job.events)])

    def complete_mock(self, job: ReviewJob) -> None:
        if (job.execution_ready or job.status != 'completed_mock' or
                job.result != _MOCK_RESULT or
                job.events != ['submitted', 'queued_mock', 'running_mock', 'completed_mock']):
            raise ValueError('Only the fixed synthetic review result may be stored')
        with self._connection(write=True) as connection:
            cursor = connection.execute('''UPDATE jobs SET status = 'completed_mock',
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
                WHERE job_id = ? AND status = 'queued_mock' ''', (job.job_id,))
            if cursor.rowcount != 1:
                raise ValueError('Only queued mock jobs can run')
            connection.executemany('INSERT INTO job_events VALUES (?, ?, ?)',
                                   [(job.job_id, i, job.events[i]) for i in (2, 3)])
            connection.execute('INSERT INTO results VALUES (?, ?, 0, ?)',
                               (job.job_id, _MOCK_RESULT['kind'], _MOCK_RESULT['message']))

    def cancel_mock(self, job_id: str) -> ReviewJob:
        """Atomically cancel a queued simulation without creating a result."""
        with self._connection(write=True) as connection:
            row = connection.execute('SELECT * FROM jobs WHERE job_id = ?', (job_id,)).fetchone()
            if row is None:
                raise KeyError(job_id)
            if row['status'] != 'queued_mock':
                raise ValueError('Only queued mock jobs can be cancelled')
            connection.execute("UPDATE jobs SET status='cancelled_mock', updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE job_id=?", (job_id,))
            connection.execute('INSERT INTO job_events VALUES (?, 2, ?)', (job_id, 'cancelled_mock'))
            return self._read_job(connection, connection.execute('SELECT * FROM jobs WHERE job_id=?', (job_id,)).fetchone())

    def job_timeline(self, job_id: str) -> dict:
        """One consistent metadata snapshot, not a scientific progress estimate."""
        with self._connection() as connection:
            row = connection.execute('SELECT * FROM jobs WHERE job_id=?', (job_id,)).fetchone()
            if row is None:
                raise KeyError(job_id)
            job = self._read_job(connection, row)
            origin = None
            if connection.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='conversation_turns'").fetchone():
                origin = connection.execute('SELECT conversation_id, revision FROM conversation_turns WHERE job_id=?', (job_id,)).fetchone()
            events = []
            for i, status in enumerate(job.events):
                timestamp = row['created_at'] if i < 2 else row['updated_at'] if i == len(job.events)-1 else None
                events.append({'sequence': i, 'status': status, 'recorded_at': timestamp})
            return {'job_id': job_id, 'status': job.status, 'created_at': row['created_at'],
                    'updated_at': row['updated_at'], 'events': events,
                    'origin': dict(origin) if origin is not None else None,
                    'execution_ready': False, 'scientific_output': False}

    @staticmethod
    def _read_job(connection: sqlite3.Connection, row: sqlite3.Row) -> ReviewJob:
        job_id = row['job_id']
        events = [event['status'] for event in connection.execute(
            'SELECT status FROM job_events WHERE job_id = ? ORDER BY sequence', (job_id,))]
        result_row = connection.execute('SELECT kind, scientific_output, message FROM results WHERE job_id = ?',
                                        (job_id,)).fetchone()
        result = dict(result_row) if result_row is not None else None
        if result is not None:
            result['scientific_output'] = bool(result['scientific_output'])
        return ReviewJob(job_id=job_id, status=row['status'], algorithm_id=row['algorithm_id'],
                         operation=row['operation'], issues=tuple(json.loads(row['issues'])),
                         warnings=tuple(json.loads(row['warnings'])), events=events, result=result,
                         execution_ready=False)

    def get_job(self, job_id: str) -> ReviewJob:
        with self._connection() as connection:
            row = connection.execute('SELECT * FROM jobs WHERE job_id = ?', (job_id,)).fetchone()
            if row is None:
                raise KeyError(job_id)
            return self._read_job(connection, row)

    def list_jobs(self) -> list[ReviewJob]:
        with self._connection() as connection:
            return [self._read_job(connection, row) for row in connection.execute(
                'SELECT * FROM jobs ORDER BY rowid')]
