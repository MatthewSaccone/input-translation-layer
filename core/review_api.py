"""Loopback API for existing metadata-only review records and mock completion.

Chat exposes non-executing preview and explicit mock queueing; no file access
or scientific execution endpoints are exposed. Run through run_review_api.py for loopback binding.
"""
from dataclasses import asdict
from pathlib import Path
import re
from threading import Lock
from time import monotonic
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field
from core.chat_preview import EXAMPLES, FixtureIntentProvider
from core.natural_language_pipeline import prepare_from_prompt
from core.validator import validate_translation_request

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse

from core.review_jobs import ReviewJobService
from core.review_storage import SQLiteReviewStore


class ChatPrompt(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    prompt: str = Field(min_length=1, max_length=2000)
    resource_refs: list[str] = Field(default_factory=list, max_length=12)


def create_app(database_path: str | Path, *, port: int = 8765, chat_provider=None) -> FastAPI:
    if not 1 <= port <= 65535:
        raise ValueError("Invalid port")
    store = SQLiteReviewStore(database_path)
    service = ReviewJobService(store=store)
    app = FastAPI(title="Local Review API", version="1.0.0", docs_url=None,
                  redoc_url=None, openapi_url="/openapi.json")
    provider = chat_provider if chat_provider is not None else FixtureIntentProvider()
    previews = {}
    preview_lock = Lock()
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
            length = request.headers.get("content-length", "0")
            if request.headers.get("transfer-encoding") is not None:
                return JSONResponse({"detail": "Chunked bodies are not supported"}, status_code=400)
            if request.url.path == "/chat/preview":
                if not length.isdecimal() or not 0 < int(length) <= 16384:
                    return JSONResponse({"detail": "A JSON body of at most 16 KiB is required"}, status_code=400)
                if request.headers.get("content-type", "").split(";", 1)[0].strip().lower() != "application/json":
                    return JSONResponse({"detail": "JSON required"}, status_code=415)
            elif length != "0":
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

    @app.get("/chat/capabilities")
    def chat_capabilities():
        return {"mode": provider.mode, "examples": list(EXAMPLES), "execution_ready": False}

    @app.post("/chat/preview")
    def chat_preview(body: ChatPrompt):
        prompt = body.prompt.strip()
        if not prompt:
            raise HTTPException(422, "Enter a non-empty prompt")
        # The browser can select existing metadata only. It cannot invent paths or
        # registrations, or submit its own allegedly validated preview.
        resources = {entry.reference: entry for entry in store.list_resources()}
        chosen = {}
        for ref in body.resource_refs:
            entry = resources.get(ref)
            if entry is None:
                raise HTTPException(422, "Select registered resource metadata only")
            if entry.input_field in chosen:
                raise HTTPException(422, "Select at most one resource per input field")
            chosen[entry.input_field] = entry.reference
        try:
            result = prepare_from_prompt(prompt, provider=provider, trusted_inputs=chosen,
                                         verify_resources=False)
        except (ValueError, RuntimeError) as exc:
            # No exception payloads from model services or prompts are returned.
            if provider.mode == "offline_fixture":
                raise HTTPException(422, "Offline fixture mode accepts only the listed examples.") from None
            raise HTTPException(503, "Local interpretation failed. Check the local model and service.") from None
        preview = result.pipeline
        report = validate_translation_request(preview.request)
        used_refs = preview.request.get("inputs", {})
        registry_issues = (service.registry.check(preview.request["algorithm_id"], used_refs)
                           if report.valid else ())
        selected_but_unused = set(body.resource_refs) - set(used_refs.values())
        if selected_but_unused:
            registry_issues = (*registry_issues, "One or more selected resources do not match this operation.")
        eligible = report.valid and preview.status in service._PREVIEW_STATUSES and not registry_issues
        token = None
        if eligible:
            with preview_lock:
                now = monotonic()
                for key, (created, _) in list(previews.items()):
                    if now - created > 600:
                        del previews[key]
                if len(previews) >= 128:
                    del previews[next(iter(previews))]
                token = uuid4().hex
                previews[token] = (now, preview)
        return {"mode": provider.mode, "request": result.request,
                "validation_valid": report.valid, "preview": asdict(preview),
                "resource_issues": registry_issues, "preview_id": token,
                "execution_ready": False}

    @app.post("/chat/previews/{preview_id}/queue")
    def queue_preview(preview_id: str):
        with preview_lock:
            saved = previews.pop(preview_id, None)
        if saved is None or monotonic() - saved[0] > 600:
            raise HTTPException(409, "Preview expired or already submitted; review again")
        return asdict(service.submit(saved[1]))

    return app
