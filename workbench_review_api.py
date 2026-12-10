"""Loopback-only legacy history and separate explicit text-chat archive for the React UI.
Does not import the native execution bridge or start the legacy API.
"""
from __future__ import annotations
import argparse
import hmac
import os
import json
from contextlib import closing
from pathlib import Path
import sqlite3
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool
from workbench_chat_archive import ARCHIVE_ID, MAX_BODY, ArchiveFull, read_archive, save_snapshot
from workbench_history import history, ID

ROOT = Path(__file__).resolve().parent
PORT = 8765


def review_summary(database: Path) -> dict:
    result = {"mode": "review_only", "execution_enabled": False,
              "storage": "not_present", "saved_conversations": None,
              "mock_review_jobs": None}
    if not database.is_file():
        return result
    try:
        with closing(sqlite3.connect(database.resolve().as_uri() + "?mode=ro", uri=True, timeout=2)) as db:
            db.execute("PRAGMA query_only=ON")
            for table, field in (("conversations", "saved_conversations"), ("jobs", "mock_review_jobs")):
                if db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,)).fetchone():
                    # Both identifiers are fixed literals, never user input.
                    result[field] = db.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            result["storage"] = "available"
    except (OSError, sqlite3.Error):
        result.update(storage="unavailable", saved_conversations=None, mock_review_jobs=None)
    return result


def create_app(database: Path, port: int = PORT, archive_token: str | None = None) -> FastAPI:
    archive = database.parent / "workbench-chat-archive.sqlite3"
    def archive_is_separate():
        try:
            return (not archive.is_symlink() and archive.resolve() != database.resolve()
                    and not (archive.exists() and database.exists() and archive.samefile(database)))
        except OSError:
            return False
    app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    @app.middleware("http")
    async def local_read_only(request: Request, call_next):
        if request.headers.get("host") != f"127.0.0.1:{port}" or request.headers.get("origin") not in (None, f"http://127.0.0.1:{port}"):
            return JSONResponse({"error": "Loopback requests only"}, status_code=403)
        path = request.url.path
        is_history = path == "/history" or (path.startswith("/history/") and ID.fullmatch(path[len("/history/"):]))
        is_archive = path == "/chat-archive" or (path.startswith("/chat-archive/") and ARCHIVE_ID.fullmatch(path[len("/chat-archive/"):]))
        if is_archive:
            supplied = request.headers.get("x-hulab-archive-token", "")
            if not archive_token or not hmac.compare_digest(supplied.encode(), archive_token.encode()) or request.headers.get("sec-fetch-site") == "cross-site":
                return JSONResponse({"error": "Local launcher connection required"}, status_code=403)
            if not archive_is_separate():
                return JSONResponse({"error": "Archive must use separate storage"}, status_code=503)
            if request.url.query or (request.method != "GET" and not (path == "/chat-archive" and request.method == "POST")):
                return JSONResponse({"error": "Unsupported archive request"}, status_code=404)
        elif request.method != "GET" or (path not in ("/health", "/summary") and not is_history) or request.url.query:
            return JSONResponse({"error": "Read-only review endpoints only"}, status_code=404)
        if is_history and (request.headers.get("x-hulab-history") != "1" or request.headers.get("sec-fetch-site") == "cross-site"):
            return JSONResponse({"error": "Explicit local history request required"}, status_code=403)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response
    @app.get("/health")
    def health():
        return {"status": "ok", "mode": "review_only", "execution_enabled": False}
    @app.get("/summary")
    def summary():
        return review_summary(database)
    @app.get("/history")
    def history_list():
        return history(database)
    @app.get("/history/{cid}")
    def history_detail(cid: str):
        return history(database, cid)
    @app.get("/chat-archive")
    @app.get("/chat-archive/{key}")
    def archive_read(key: str | None = None):
        try:
            return read_archive(archive, key)
        except (OSError, sqlite3.Error, ValueError):
            return JSONResponse({"error": "Archive unavailable"}, status_code=503)

    @app.post("/chat-archive")
    async def archive_save(request: Request):
        if request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
            return JSONResponse({"error": "JSON required"}, status_code=415)
        data = bytearray()
        async for chunk in request.stream():
            if len(data) + len(chunk) > MAX_BODY:
                return JSONResponse({"error": "Snapshot too large"}, status_code=413)
            data.extend(chunk)
        try:
            return await run_in_threadpool(save_snapshot, archive, json.loads(data))
        except (ValueError, TypeError, UnicodeError, RecursionError):
            return JSONResponse({"error": "Invalid text snapshot"}, status_code=400)
        except ArchiveFull:
            return JSONResponse({"error": "Archive limit reached"}, status_code=409)
        except (OSError, sqlite3.Error):
            return JSONResponse({"error": "Archive unavailable"}, status_code=503)
    return app


def main():
    import uvicorn
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, default=ROOT / "data/review-jobs.sqlite3")
    args = parser.parse_args()
    uvicorn.run(create_app(args.database, archive_token=os.environ.get("HULAB_ARCHIVE_TOKEN")), host="127.0.0.1", port=PORT, proxy_headers=False, server_header=False)

if __name__ == "__main__":
    main()
