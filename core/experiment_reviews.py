"""Local administrative review notes for saved experiment metadata only."""
from datetime import datetime, timezone


class ReviewConflict(Exception):
    pass


class ExperimentReviews:
    def __init__(self, records):
        self.records = records
        with records.store._connection(write=True) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS standalone_review_notes (
                source_key TEXT NOT NULL, run_id TEXT NOT NULL,
                revision INTEGER NOT NULL, label TEXT NOT NULL, note TEXT NOT NULL,
                updated_at TEXT NOT NULL, PRIMARY KEY(source_key, run_id),
                FOREIGN KEY(source_key, run_id) REFERENCES
                standalone_experiment_records(source_key, run_id))''')

    def attach(self, view):
        scope = self.records.scope
        ids = [r['run_id'] for r in view['records'] if r['saved_inventory'] is not None]
        found = {}
        if scope is not None and ids:
            with self.records.store._connection() as db:
                rows = db.execute('SELECT run_id, revision, label, note, updated_at FROM standalone_review_notes WHERE source_key = ? AND run_id IN (' + ','.join('?' for _ in ids) + ')', (scope, *ids)).fetchall()
            found = {r['run_id']: dict(r) for r in rows}
        for r in view['records']:
            r['administrative_review'] = found.get(r['run_id']) if r['saved_inventory'] is not None else None
        return view

    def save(self, run_id, revision, label, note):
        scope = self.records.scope
        if scope is None:
            raise KeyError(run_id)
        with self.records.store._connection(write=True) as db:
            if db.execute('SELECT 1 FROM standalone_experiment_records WHERE source_key=? AND run_id=?', (scope, run_id)).fetchone() is None:
                raise KeyError(run_id)
            old = db.execute('SELECT revision FROM standalone_review_notes WHERE source_key=? AND run_id=?', (scope, run_id)).fetchone()
            if revision != (old['revision'] if old else 0):
                raise ReviewConflict()
            result = dict(run_id=run_id, revision=revision+1, label=label, note=note,
                          updated_at=datetime.now(timezone.utc).isoformat())
            db.execute('''INSERT INTO standalone_review_notes VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT(source_key,run_id) DO UPDATE SET revision=excluded.revision,
                label=excluded.label,note=excluded.note,updated_at=excluded.updated_at''',
                (scope, run_id, result['revision'], label, note, result['updated_at']))
        return result
