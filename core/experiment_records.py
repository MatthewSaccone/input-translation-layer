"""Persistent, metadata-only observations of externally created run folders."""
from datetime import datetime, timezone
from hashlib import sha256
import json
from pathlib import Path

from core.standalone_runs import inventory

LIMIT = 50


class ExperimentRecords:
    def __init__(self, store, directory: Path | None):
        self.store = store
        try:
            self.directory = directory.resolve() if directory is not None else None
        except (OSError, RuntimeError, ValueError):
            self.directory = None
        # The configured source is scoped locally; paths and scope keys never leave the API.
        self.scope = (sha256(str(self.directory).encode('utf-8')).hexdigest()
                      if self.directory is not None else None)
        with store._connection(write=True) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS standalone_experiment_records (
                source_key TEXT NOT NULL, run_id TEXT NOT NULL,
                first_observed_at TEXT NOT NULL, last_observed_at TEXT NOT NULL,
                metadata_json TEXT NOT NULL,
                PRIMARY KEY (source_key, run_id))''')

    def list(self):
        result = {'algorithm_id': 'rl_diffusion', 'source': 'saved_standalone_inventory',
                  'status': 'not_configured' if self.scope is None else 'ok',
                  'records': [], 'truncated': False, 'execution_enabled': False,
                  'scientific_validation': 'not_assessed'}
        if self.scope is None:
            return result
        with self.store._connection() as db:
            rows = db.execute('''SELECT first_observed_at, last_observed_at, metadata_json
                FROM standalone_experiment_records WHERE source_key = ?
                ORDER BY run_id DESC LIMIT ?''', (self.scope, LIMIT + 1)).fetchall()
        result['truncated'] = len(rows) > LIMIT
        result['records'] = [dict(json.loads(row['metadata_json']),
                                  first_observed_at=row['first_observed_at'],
                                  last_observed_at=row['last_observed_at']) for row in rows[:LIMIT]]
        return result

    def snapshot(self):
        # Never accept filesystem paths, metadata or result values from an HTTP client.
        scan = inventory(self.directory)
        result = {'status': scan['status'], 'saved_count': 0,
                  'truncated': scan['truncated'], 'execution_enabled': False,
                  'scientific_validation': 'not_assessed'}
        if scan['status'] != 'ok' or self.scope is None:
            return result
        # Store only last observed metadata; this is not a live existence guarantee.
        with self.store._connection(write=True) as db:
            observed = datetime.now(timezone.utc).isoformat()
            for run in scan['runs']:
                db.execute('''INSERT INTO standalone_experiment_records
                    (source_key, run_id, first_observed_at, last_observed_at, metadata_json)
                    VALUES (?, ?, ?, ?, ?)
                    ON CONFLICT(source_key, run_id) DO UPDATE SET
                    last_observed_at=excluded.last_observed_at,
                    metadata_json=excluded.metadata_json''',
                    (self.scope, run['run_id'], observed, observed, json.dumps(run)))
        result['saved_count'] = len(scan['runs'])
        return result
