"""Explicit text-only snapshots of local browser conversations. Not active agent state."""
from __future__ import annotations
from contextlib import closing
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import sqlite3

MAX_BODY = 128 * 1024
MAX_MESSAGES = 100
MAX_TEXT = 8000
MAX_ARCHIVES = 200
ARCHIVE_ID = re.compile(r'[0-9a-f]{64}', re.ASCII)

class ArchiveFull(Exception):
    pass


def validate_snapshot(value):
    if not isinstance(value, dict) or set(value) != {'title', 'messages'}:
        raise ValueError('Invalid snapshot')
    title, messages = value['title'], value['messages']
    if not isinstance(title, str) or not title.strip() or len(title) > 120:
        raise ValueError('Invalid title')
    if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_MESSAGES:
        raise ValueError('Invalid message count')
    for m in messages:
        if not isinstance(m, dict) or set(m) != {'role', 'text'} or m['role'] not in ('user', 'assistant'):
            raise ValueError('Only plain user and assistant text is accepted')
        if not isinstance(m['text'], str) or not m['text'].strip() or len(m['text']) > MAX_TEXT:
            raise ValueError('Invalid message text')
    # Strict encoding rejects lone surrogate characters and keeps request sizes bounded.
    body = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':')).encode('utf-8')
    if len(body) > MAX_BODY:
        raise ValueError('Snapshot is too large')
    return body


def save_snapshot(database: Path, value: dict) -> dict:
    body = validate_snapshot(value)
    key = hashlib.sha256(body).hexdigest()
    # Only the dedicated archive is writable, never the legacy review database.
    database.parent.mkdir(parents=True, exist_ok=True)
    with closing(sqlite3.connect(database, timeout=2)) as db, db:
        db.execute('CREATE TABLE IF NOT EXISTS chat_archive(id TEXT PRIMARY KEY, saved_at TEXT NOT NULL, title TEXT NOT NULL, message_count INTEGER NOT NULL, snapshot TEXT NOT NULL)')
        db.execute('BEGIN IMMEDIATE')
        row = db.execute('SELECT saved_at FROM chat_archive WHERE id=?', (key,)).fetchone()
        if row:
            return {'id': key, 'saved_at': row[0], 'already_saved': True}
        if db.execute('SELECT COUNT(*) FROM chat_archive').fetchone()[0] >= MAX_ARCHIVES:
            raise ArchiveFull('Archive limit reached')
        now = datetime.now(timezone.utc).isoformat()
        db.execute('INSERT INTO chat_archive VALUES (?, ?, ?, ?, ?)', (key, now, value['title'], len(value['messages']), body.decode('utf-8')))
        return {'id': key, 'saved_at': now, 'already_saved': False}


def read_archive(database: Path, key: str | None = None) -> dict:
    if key is not None and not ARCHIVE_ID.fullmatch(key):
        raise ValueError('Invalid archive ID')
    if not database.is_file():
        return {'snapshot': None} if key else {'archives': []}
    with closing(sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True, timeout=2)) as db:
        db.execute('PRAGMA query_only=ON')
        db.row_factory = sqlite3.Row
        if key is None:
            rows = db.execute('SELECT id, saved_at, title, message_count FROM chat_archive ORDER BY saved_at DESC, id DESC LIMIT ?', (MAX_ARCHIVES,))
            return {'archives': [dict(r) for r in rows]}
        row = db.execute('SELECT saved_at, snapshot FROM chat_archive WHERE id=?', (key,)).fetchone()
        if row is None:
            return {'snapshot': None}
        value = json.loads(row['snapshot'])
        if hashlib.sha256(validate_snapshot(value)).hexdigest() != key:
            raise ValueError('Archive integrity check failed')
        return {'snapshot': {'id': key, 'saved_at': row['saved_at'], **value}}
