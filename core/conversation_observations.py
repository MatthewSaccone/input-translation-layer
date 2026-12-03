"""Explicit conversation bookmarks of saved external inventory metadata only."""
from datetime import datetime, timezone
from hashlib import sha256
import json

LIMIT = 50


def observation_token(scope, run_id, observed_at):
    # Binds the selection to the source and the exact saved observation revision.
    # Not an authentication credential; the API is restricted to loopback.
    return sha256(json.dumps([scope, run_id, observed_at]).encode()).hexdigest()


class ObservationConflict(ValueError):
    pass


class ConversationObservations:
    def __init__(self, experiments):
        self.experiments = experiments
        self.store = experiments.store
        with self.store._connection(write=True) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS conversation_observation_references (
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                source_key TEXT NOT NULL, run_id TEXT NOT NULL, observed_at TEXT NOT NULL,
                linked_at TEXT NOT NULL, file_count INTEGER NOT NULL, total_bytes INTEGER NOT NULL,
                PRIMARY KEY(conversation_id, source_key, run_id, observed_at),
                FOREIGN KEY(source_key, run_id) REFERENCES standalone_experiment_records(source_key, run_id))''')

    @staticmethod
    def _check_conversation(db, cid):
        if db.execute('SELECT 1 FROM conversations WHERE id=?', (cid,)).fetchone() is None:
            raise KeyError(cid)

    @staticmethod
    def _list(db, cid):
        rows = db.execute('''SELECT run_id, observed_at, linked_at, file_count, total_bytes
            FROM conversation_observation_references WHERE conversation_id=?
            ORDER BY linked_at DESC, rowid DESC LIMIT ?''', (cid, LIMIT)).fetchall()
        return {'source': 'conversation_observation_references', 'conversation_id': cid,
                'execution_enabled': False, 'scientific_validation': 'not_assessed',
                'availability': 'historical_only', 'records': [dict(row) for row in rows]}

    def list(self, cid):
        with self.store._connection() as db:
            self._check_conversation(db, cid)
            return self._list(db, cid)

    def attach(self, cid, run_id, token):
        scope = self.experiments.scope
        with self.store._connection(write=True) as db:
            self._check_conversation(db, cid)
            row = db.execute('''SELECT last_observed_at, metadata_json
                FROM standalone_experiment_records WHERE source_key=? AND run_id=?''',
                (scope, run_id)).fetchone()
            if row is None:
                raise KeyError(run_id)
            observed = row['last_observed_at']
            if observation_token(scope, run_id, observed) != token:
                raise ObservationConflict('Saved observation changed. Reopen the experiment and select it again.')
            existing = db.execute('''SELECT 1 FROM conversation_observation_references
                WHERE conversation_id=? AND source_key=? AND run_id=? AND observed_at=?''',
                (cid, scope, run_id, observed)).fetchone()
            if existing is None:
                count = db.execute('SELECT COUNT(*) FROM conversation_observation_references WHERE conversation_id=?', (cid,)).fetchone()[0]
                if count >= LIMIT:
                    raise ObservationConflict('Conversation reference limit reached.')
                metadata = json.loads(row['metadata_json'])
                db.execute('''INSERT INTO conversation_observation_references
                    (conversation_id, source_key, run_id, observed_at, linked_at, file_count, total_bytes)
                    VALUES (?, ?, ?, ?, ?, ?, ?)''',
                    (cid, scope, run_id, observed, datetime.now(timezone.utc).isoformat(),
                     metadata['artifact_count'], metadata['total_bytes']))
            return self._list(db, cid)
