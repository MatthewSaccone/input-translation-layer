"""Additive, local conversation history; no model execution or external I/O."""
import json
from uuid import uuid4

from core.review_storage import SQLiteReviewStore


class ConversationConflict(ValueError):
    pass


class ConversationStore:
    MAX_TURNS = 50

    def __init__(self, store: SQLiteReviewStore):
        self.store = store
        with store._connection(write=True) as db:
            db.execute('''CREATE TABLE IF NOT EXISTS conversations (
                id TEXT PRIMARY KEY, revision INTEGER NOT NULL DEFAULT 0,
                title TEXT NOT NULL DEFAULT 'New chat',
                updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')))''')
            db.execute('''CREATE TABLE IF NOT EXISTS conversation_turns (
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                revision INTEGER NOT NULL, prompt TEXT NOT NULL, effective_prompt TEXT NOT NULL,
                action TEXT NOT NULL, resource_refs TEXT NOT NULL, review TEXT NOT NULL,
                job_id TEXT UNIQUE REFERENCES jobs(job_id),
                PRIMARY KEY(conversation_id, revision))''')

    def create(self):
        cid = uuid4().hex
        with self.store._connection(write=True) as db:
            db.execute('INSERT INTO conversations(id) VALUES (?)', (cid,))
        return self.get(cid)

    def list(self):
        with self.store._connection() as db:
            return [dict(row) for row in db.execute('SELECT * FROM conversations ORDER BY updated_at DESC, rowid DESC LIMIT 100')]

    @staticmethod
    def _get(db, cid):
        row = db.execute('SELECT * FROM conversations WHERE id=?', (cid,)).fetchone()
        if row is None:
            raise KeyError(cid)
        return dict(row)

    def get(self, cid):
        with self.store._connection() as db:
            result = self._get(db, cid)
            result['turns'] = []
            for row in db.execute('SELECT * FROM conversation_turns WHERE conversation_id=? ORDER BY revision', (cid,)):
                turn = dict(row)
                for field in ('resource_refs', 'review'):
                    turn[field] = json.loads(turn[field])
                # Approval eligibility is scoped to the current unapproved turn.
                turn['can_approve'] = bool(turn['review']['eligible'] and not turn['job_id'] and turn['revision']==result['revision'])
                result['turns'].append(turn)
            return result

    def append(self, cid, expected, prompt, effective_prompt, action, refs, review):
        with self.store._connection(write=True) as db:
            current = self._get(db, cid)
            if current['revision'] != expected:
                raise ConversationConflict('Conversation changed; reload before submitting.')
            if db.execute('SELECT COUNT(*) FROM conversation_turns WHERE conversation_id=?',(cid,)).fetchone()[0] >= self.MAX_TURNS:
                raise ConversationConflict('Conversation limit reached. Start a new chat.')
            revision = expected + 1
            db.execute('INSERT INTO conversation_turns VALUES (?,?,?,?,?,?,?,NULL)',
                       (cid,revision,prompt,effective_prompt,action,json.dumps(refs),json.dumps(review,allow_nan=False)))
            db.execute("UPDATE conversations SET revision=?, title=?, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?",
                       (revision, prompt[:70] if expected==0 else current['title'], cid))
        return self.get(cid)

    def approve(self, cid, expected, job):
        with self.store._connection(write=True) as db:
            current = self._get(db,cid)
            turn = db.execute('SELECT * FROM conversation_turns WHERE conversation_id=? AND revision=?',(cid,expected)).fetchone()
            if (current['revision']!=expected or turn is None or turn['job_id'] or
                    not json.loads(turn['review'])['eligible'] or job.status!='queued_mock'):
                raise ConversationConflict('Only the latest eligible, unapproved review can be queued.')
            self.store.insert_job_in_transaction(db,job)
            db.execute('UPDATE conversation_turns SET job_id=? WHERE conversation_id=? AND revision=?',(job.job_id,cid,expected))
            # Bump revision so in-flight revisions cannot commit against the approved state.
            db.execute("UPDATE conversations SET revision=revision+1, updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?",(cid,))
        return self.get(cid)
