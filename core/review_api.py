"""Loopback API for existing metadata-only review records and mock completion.

No request translation, file access endpoints, scientific execution, or external
provider calls are exposed. Run through run_review_api.py for loopback binding.
"""
from dataclasses import asdict
from pathlib import Path
import re

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

from core.review_jobs import ReviewJobService
from core.review_storage import SQLiteReviewStore


def create_app(database_path: str | Path, *, port: int = 8765) -> FastAPI:
    if not 1 <= port <= 65535:
        raise ValueError("Invalid port")
    store = SQLiteReviewStore(database_path)
    service = ReviewJobService(store=store)
    app = FastAPI(title="Local Review API", version="1.0.0", docs_url=None,
                  redoc_url=None, openapi_url="/openapi.json")
    allowed_host = f"127.0.0.1:{port}"
    allowed_origin = f"http://{allowed_host}"

    @app.middleware("http")
    async def local_requests_only(request: Request, call_next):
        # Reject foreign Host/Origin (including browser DNS-rebinding attempts).
        # No CORS middleware: use the same origin or a trusted local client.
        if request.headers.get("host") != allowed_host:
            return JSONResponse({"detail": "Loopback Host required"}, status_code=400)
        origin = request.headers.get("origin")
        if origin is not None and origin != allowed_origin:
            return JSONResponse({"detail": "Foreign origin rejected"}, status_code=403)
        if request.method == "POST":
            if request.headers.get("x-review-mode") != "mock":
                return JSONResponse({"detail": "Explicit mock mode required"}, status_code=403)
            if (request.headers.get("content-length", "0") != "0" or
                    request.headers.get("transfer-encoding") is not None):
                return JSONResponse({"detail": "Request body is not supported"}, status_code=400)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    def get_job(job_id: str):
        if re.fullmatch(r"[0-9a-f]{32}", job_id) is None:
            raise HTTPException(status_code=404, detail="Review job not found")
        try:
            return service.get(job_id)
        except KeyError:
            raise HTTPException(status_code=404, detail="Review job not found") from None

    @app.get("/health")
    def health():
        # Probe the actual store rather than returning an unconditional success.
        try:
            with store._connection() as connection:
                connection.execute("SELECT 1 FROM jobs LIMIT 1").fetchone()
        except Exception:
            raise HTTPException(status_code=503, detail="Review storage unavailable") from None
        return {"status": "ok", "mode": "mock_review", "execution_ready": False}

    @app.get("/resources")
    def resources():
        return [asdict(entry) for entry in store.list_resources()]

    @app.get("/jobs")
    def jobs():
        return [asdict(job) for job in service.list_jobs()]

    @app.get("/jobs/{job_id}")
    def job(job_id: str):
        return asdict(get_job(job_id))

    @app.get("/jobs/{job_id}/events")
    def events(job_id: str):
        record = get_job(job_id)
        return {"job_id": job_id, "events": record.events}

    @app.get("/jobs/{job_id}/results")
    def results(job_id: str):
        record = get_job(job_id)
        return {"job_id": job_id, "result": record.result, "execution_ready": False}

    @app.post("/jobs/{job_id}/complete-mock")
    def complete_mock(job_id: str):
        get_job(job_id)
        try:
            return asdict(service.run_mock(job_id))
        except KeyError:
            raise HTTPException(status_code=404, detail="Review job not found") from None
        except ValueError:
            raise HTTPException(status_code=409, detail="Only queued mock jobs can complete") from None

    return app
