"""Bounded, read-only legacy conversation history (no pipeline imports)."""
from contextlib import closing
from pathlib import Path
import re
import sqlite3

ID = re.compile(r'[0-9a-f]{32}', re.ASCII)
MAX_CONVERSATIONS = 100
MAX_TURNS = 50
MAX_PROMPT = 4000


def history(database: Path, cid: str | None = None) -> dict:
    base = {'mode': 'review_only', 'execution_enabled': False}
    if cid is not None and not ID.fullmatch(cid):
        return {**base, 'storage': 'not_found'}
    if not database.is_file():
        return {**base, 'storage': 'not_present'}
    try:
        with closing(sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True, timeout=2)) as db:
            db.execute('PRAGMA query_only=ON')
            db.row_factory = sqlite3.Row
            db.execute('BEGIN')
            # Query only the display fields, never effective prompts, reviews, references, jobs or results.
            if cid is None:
                rows = db.execute('''SELECT c.id, substr(c.title, 1, 120) AS title,
                    substr(c.updated_at, 1, 40) AS updated_at,
                    (SELECT COUNT(*) FROM conversation_turns t WHERE t.conversation_id=c.id) AS turn_count
                    FROM conversations c ORDER BY c.updated_at DESC, c.id DESC LIMIT ?''', (MAX_CONVERSATIONS,))
                records = [dict(row) for row in rows if isinstance(row['id'], str) and ID.fullmatch(row['id'])]
                return {**base, 'storage': 'available', 'conversations': records, 'limit': MAX_CONVERSATIONS}
            row = db.execute('SELECT id, substr(title, 1, 120) AS title, substr(updated_at, 1, 40) AS updated_at FROM conversations WHERE id=?', (cid,)).fetchone()
            if row is None:
                return {**base, 'storage': 'not_found'}
            turns = [dict(t) for t in db.execute('''SELECT revision, substr(prompt, 1, ?) AS prompt,
                length(prompt)>? AS truncated FROM conversation_turns WHERE conversation_id=?
                ORDER BY revision LIMIT ?''', (MAX_PROMPT, MAX_PROMPT, cid, MAX_TURNS))]
            return {**base, 'storage': 'available', 'conversation': dict(row), 'turns': turns, 'limit': MAX_TURNS}
    except (OSError, sqlite3.Error):
        return {**base, 'storage': 'unavailable'}
