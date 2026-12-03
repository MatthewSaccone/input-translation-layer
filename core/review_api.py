"""Loopback API for existing metadata-only review records and mock completion.

Chat exposes non-executing preview, persistent conversation history and explicit
mock queueing and read-only standalone output metadata; no artifact content or scientific execution endpoints are exposed. Run through run_review_api.py for loopback binding.
"""
from dataclasses import asdict
from pathlib import Path
import re
from threading import Lock
from time import monotonic
from typing import Any, Literal
from uuid import uuid4

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from core.algorithm_registry import registry_view
from core.chat_preview import EXAMPLES, FixtureIntentProvider
from core.conversation_observations import ConversationObservations, ObservationConflict
from core.conversation_storage import ConversationConflict, ConversationStore
from core.demo_workflows import DemoConflict, DemoWorkflows
from core.experiment_records import ExperimentRecords
from core.experiment_results import results_view
from core.experiment_reviews import ExperimentReviews, ReviewConflict
from core.historical_observations import previous_observations
from core.interface_review import rl_diffusion_interface_review
from core.local_resources import resources_view
from core.mac_amp_connection import MacAmpConnection
from core.native_api import build_native_router
from core.natural_language_pipeline import prepare_from_prompt
from core.pipeline import PipelineResult
from core.review_jobs import ReviewJobService
from core.review_storage import SQLiteReviewStore
from core.rl_diffusion_bundle import RlDiffusionBundle
from core.standalone_runs import inventory
from core.unified_activity import activity_view
from core.validator import validate_translation_request


class ChatPrompt(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    prompt: str = Field(min_length=1, max_length=2000)
    resource_refs: list[str] = Field(default_factory=list, max_length=12)


class ConversationTurn(ChatPrompt):
    revision: int = Field(ge=0)
    action: Literal["new", "replace", "followup", "retry"] = "new"


class ConversationApproval(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=1)


class ObservationReference(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    run_id: str = Field(pattern=r"^[0-9]{8}T[0-9]{6}_[0-9]{6}Z$")
    token: str = Field(pattern=r"^[0-9a-f]{64}$")


class ExperimentReviewUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    run_id: str = Field(pattern=r"^[0-9]{8}T[0-9]{6}_[0-9]{6}Z$")
    revision: int = Field(ge=0, le=2147483647)
    label: Literal["unreviewed", "metadata_reviewed", "follow_up"]
    note: str = Field(max_length=1000)


class DemoCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    template: Literal["success", "recoverable_failure"]


class DemoAction(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    revision: int = Field(ge=0, le=20)
    action: Literal["start", "advance", "retry", "cancel"]


def create_app(
    database_path: str | Path,
    *,
    port: int = 8765,
    chat_provider=None,
    mac_amp_connection: MacAmpConnection | None = None,
    rl_diffusion_bundle: RlDiffusionBundle | None = None,
    mac_amp_directory: Path | None = None,
    package_catalog_provider=None,
    native_bridge: Any = None,
    native_enabled: bool = True,
    native_runs_dir: Path | None = None,
    mac_amp_port: int = 8766,
) -> FastAPI:
    if not 1 <= port <= 65535:
        raise ValueError("Invalid port")
    store = SQLiteReviewStore(database_path)
    demos = DemoWorkflows(store)
    service = ReviewJobService(store=store)
    conversations = ConversationStore(store)
    experiments = ExperimentRecords(store, rl_diffusion_bundle.directory if rl_diffusion_bundle else None)
    experiment_reviews = ExperimentReviews(experiments)
    observation_refs = ConversationObservations(experiments)

    app = FastAPI(
        title="Local Review API",
        version="1.0.0",
        docs_url=None,
        redoc_url=None,
        openapi_url="/openapi.json",
    )
    app.state.native_bridge = native_bridge
    app.state.native_enabled = bool(native_enabled)
    app.state.native_runs_dir = native_runs_dir
    app.state.mac_amp_port = mac_amp_port

    provider = chat_provider if chat_provider is not None else FixtureIntentProvider()
    previews = {}
    preview_lock = Lock()
    allowed_host = f"127.0.0.1:{port}"
    allowed_origin = f"http://{allowed_host}"

    @app.middleware("http")
    async def local_requests_only(request: Request, call_next):
        if request.headers.get("host") != allowed_host:
            return JSONResponse({"detail": "Loopback Host required"}, status_code=400)
        origin = request.headers.get("origin")
        if origin is not None and origin != allowed_origin:
            return JSONResponse({"detail": "Foreign origin rejected"}, status_code=403)
        if request.method == "POST":
            if request.url.path.startswith("/native/"):
                expected_mode = "native"
            elif request.url.path == "/demo-workflows" or re.fullmatch(
                r"/demo-workflows/[0-9a-f]{32}/action", request.url.path
            ):
                expected_mode = "demo"
            else:
                expected_mode = {
                    "/experiments/standalone/snapshot": "inventory",
                    "/experiments/review-notes": "notes",
                }.get(request.url.path, "mock")
            if re.fullmatch(r"/conversations/[0-9a-f]{32}/observation-references", request.url.path):
                expected_mode = "reference"
            if request.headers.get("x-review-mode") != expected_mode:
                return JSONResponse({"detail": f"Explicit {expected_mode} mode required"}, status_code=403)
            length = request.headers.get("content-length", "0")
            if request.headers.get("transfer-encoding") is not None:
                return JSONResponse({"detail": "Chunked bodies are not supported"}, status_code=400)
            if (
                expected_mode in ("demo", "reference", "native")
                or request.url.path in ("/chat/preview", "/experiments/review-notes")
                or re.fullmatch(r"/conversations/[0-9a-f]{32}/(?:turns|approve)", request.url.path)
            ):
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

    @app.get("/demo-workflows")
    def demo_list():
        return demos.list()

    @app.post("/demo-workflows")
    def demo_create(body: DemoCreate):
        return demos.create(body.template)

    def check_demo_id(workflow_id):
        if not re.fullmatch(r"[0-9a-f]{32}", workflow_id):
            raise HTTPException(404, "Demonstration not found")

    @app.get("/demo-workflows/{workflow_id}")
    def demo_get(workflow_id: str):
        check_demo_id(workflow_id)
        try:
            return demos.get(workflow_id)
        except KeyError:
            raise HTTPException(404, "Demonstration not found") from None

    @app.post("/demo-workflows/{workflow_id}/action")
    def demo_action(workflow_id: str, body: DemoAction):
        check_demo_id(workflow_id)
        try:
            return demos.transition(workflow_id, body.revision, body.action)
        except KeyError:
            raise HTTPException(404, "Demonstration not found") from None
        except DemoConflict as exc:
            raise HTTPException(409, str(exc)) from None

    @app.get("/health")
    def health():
        # Probe the actual store rather than returning an unconditional success.
        try:
            with store._connection() as connection:
                connection.execute("SELECT 1 FROM jobs LIMIT 1").fetchone()
        except Exception:
            raise HTTPException(status_code=503, detail="Review storage unavailable") from None
        return {"status": "ok", "mode": "mock_review", "execution_ready": False}

    @app.get("/integrations/mac-amp/status")
    def mac_amp_status():
        return (mac_amp_connection or MacAmpConnection()).status()

    @app.get("/integrations/rl-diffusion/status")
    def rl_diffusion_status():
        return (rl_diffusion_bundle or RlDiffusionBundle()).status()

    @app.get("/integrations/rl-diffusion/runs")
    def rl_diffusion_runs():
        return inventory(rl_diffusion_bundle.directory if rl_diffusion_bundle else None)

    @app.get("/algorithms/registry")
    def algorithms_registry():
        result = registry_view(store, mac_amp_connection, rl_diffusion_bundle)
        if package_catalog_provider is not None:
            result['registered_packages'] = package_catalog_provider()
        return result

    @app.get("/experiments/activity")
    def experiments_activity():
        return activity_view(store, experiments)

    @app.get("/experiments/results")
    def experiment_results():
        result = experiment_reviews.attach(results_view(experiments))
        result['previous_locations'] = previous_observations(experiments)
        return result

    @app.post("/experiments/review-notes")
    def save_experiment_review(update: ExperimentReviewUpdate):
        try:
            return experiment_reviews.save(update.run_id, update.revision, update.label, update.note)
        except KeyError:
            raise HTTPException(status_code=404, detail="Saved experiment not found") from None
        except ReviewConflict:
            raise HTTPException(status_code=409, detail="Review changed; refresh before saving") from None

    @app.get("/integrations/rl-diffusion/interface-review")
    def rl_diffusion_interface():
        return rl_diffusion_interface_review()

    @app.get("/experiments/standalone")
    def standalone_experiments():
        return experiments.list()

    @app.post("/experiments/standalone/snapshot")
    def snapshot_standalone_experiments():
        return experiments.snapshot()

    @app.get("/resources/inventory")
    def resource_inventory():
        return resources_view(store, mac_amp_directory, rl_diffusion_bundle.directory if rl_diffusion_bundle else None)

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

    @app.get("/jobs/{job_id}/timeline")
    def timeline(job_id: str):
        get_job(job_id)
        try:
            return store.job_timeline(job_id)
        except KeyError:
            raise HTTPException(404, "Review job not found") from None

    @app.post("/jobs/{job_id}/cancel-mock")
    def cancel_mock(job_id: str):
        get_job(job_id)
        try:
            return asdict(service.cancel_mock(job_id))
        except KeyError:
            raise HTTPException(404, "Review job not found") from None
        except ValueError:
            raise HTTPException(409, "Only queued mock jobs can be cancelled") from None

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

    def build_review(body: ChatPrompt, previous_request=None):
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
                                         verify_resources=False, previous_request=previous_request)
        except (ValueError, RuntimeError) as exc:
            # No exception payloads from model services or prompts are returned.
            if provider.mode == "offline_fixture":
                raise HTTPException(422, "Offline fixture mode accepts only the listed examples.") from None
            if provider.mode == "openai_api":
                raise HTTPException(503, "OpenAI interpretation failed. Check API key, model access, billing and connectivity.") from None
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
        return {"mode": provider.mode, "request": result.request,
                "validation_valid": report.valid, "preview": asdict(preview),
                "resource_issues": registry_issues, "eligible": bool(eligible),
                "execution_ready": False}, preview

    @app.post("/chat/preview")
    def chat_preview(body: ChatPrompt):
        data, preview = build_review(body)
        token = None
        if data.pop("eligible"):
            with preview_lock:
                now = monotonic()
                for key, (created, _) in list(previews.items()):
                    if now - created > 600:
                        del previews[key]
                if len(previews) >= 128:
                    del previews[next(iter(previews))]
                token = uuid4().hex
                previews[token] = (now, preview)
        return {**data, "preview_id": token}

    def conversation(cid):
        if not re.fullmatch(r"[0-9a-f]{32}", cid):
            raise HTTPException(404, "Conversation not found")
        try:
            return conversations.get(cid)
        except KeyError:
            raise HTTPException(404, "Conversation not found") from None

    @app.get("/conversations")
    def list_conversations():
        return conversations.list()

    @app.post("/conversations")
    def create_conversation():
        return conversations.create()

    @app.get("/conversations/{cid}")
    def get_conversation(cid: str):
        return conversation(cid)

    @app.get("/conversations/{cid}/observation-references")
    def list_observation_references(cid: str):
        if not re.fullmatch(r"[0-9a-f]{32}", cid):
            raise HTTPException(404, "Conversation not found")
        try:
            return observation_refs.list(cid)
        except KeyError:
            raise HTTPException(404, "Conversation not found") from None

    @app.post("/conversations/{cid}/observation-references")
    def attach_observation_reference(cid: str, body: ObservationReference):
        if not re.fullmatch(r"[0-9a-f]{32}", cid):
            raise HTTPException(404, "Conversation not found")
        try:
            return observation_refs.attach(cid, body.run_id, body.token)
        except KeyError:
            raise HTTPException(404, "Conversation or saved observation not found") from None
        except ObservationConflict as exc:
            raise HTTPException(409, str(exc)) from None

    @app.post("/conversations/{cid}/turns")
    def add_turn(cid: str, body: ConversationTurn):
        current = conversation(cid)
        if current['revision'] != body.revision:
            raise HTTPException(409, "Conversation changed; reload before submitting.")
        last = current['turns'][-1] if current['turns'] else None
        prior = None
        prompt = body.prompt.strip()
        if not prompt:
            raise HTTPException(422, "Enter a non-empty prompt")
        if body.action in ('followup','retry','replace') and not last:
            raise HTTPException(422, "Start a request before revising it.")
        effective = prompt
        if body.action == 'retry':
            effective = last['effective_prompt']
            prior = last['review'].get('prior_context')
        elif body.action == 'followup':
            if provider.mode == 'offline_fixture':
                raise HTTPException(422, "Offline examples support full replacement or retry with selected metadata. An LLM provider is required for free-form follow-ups.")
            prior = last['review']['request']
        review, _ = build_review(ChatPrompt(prompt=effective, resource_refs=body.resource_refs), prior)
        # Persist only server-produced reviews, not a client-supplied interpretation.
        review['prior_context'] = prior
        review['message'] = ('Review ready for explicit mock approval.' if review['eligible'] else
                             'Clarification required. Check the validation and resource issues, then revise the request or retry with the correct registered metadata.')
        try:
            return conversations.append(cid, body.revision, prompt, effective, body.action, body.resource_refs, review)
        except ConversationConflict as exc:
            raise HTTPException(409, str(exc)) from None

    @app.post("/conversations/{cid}/approve")
    def approve_conversation(cid: str, body: ConversationApproval):
        current = conversation(cid)
        last = current['turns'][-1] if current['turns'] else None
        if not last or current['revision'] != body.revision or not last['can_approve']:
            raise HTTPException(409, "Only the latest eligible, unapproved review can be queued.")
        job = service.prepare_job(PipelineResult(**last['review']['preview']))
        try:
            return conversations.approve(cid, body.revision, job)
        except ConversationConflict as exc:
            raise HTTPException(409, str(exc)) from None

    @app.post("/chat/previews/{preview_id}/queue")
    def queue_preview(preview_id: str):
        with preview_lock:
            saved = previews.pop(preview_id, None)
        if saved is None or monotonic() - saved[0] > 600:
            raise HTTPException(409, "Preview expired or already submitted; review again")
        return asdict(service.submit(saved[1]))

    app.state.native_bridge = native_bridge
    app.state.native_enabled = bool(native_enabled and native_bridge is not None)
    app.include_router(build_native_router())
    return app
