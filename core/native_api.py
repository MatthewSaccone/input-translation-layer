"""FastAPI router for native scientific algorithm preview and execution."""
from __future__ import annotations

import re
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from core.native_execution import (
    NativeConflict,
    NativeExecutionBridge,
    NativeNotFound,
    NativeValidationError,
)
from core.native_runtime import execute_native_request, is_native_mode_enabled, preview_native_request

_RUN_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")


class NativePreviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    algorithm_id: Literal["rl_diffusion", "mac_amp"] | str = Field(min_length=1, max_length=64)
    request: dict[str, Any] = Field(default_factory=dict)


class NativeExecuteRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    algorithm_id: Literal["rl_diffusion", "mac_amp"] | str = Field(min_length=1, max_length=64)
    request: dict[str, Any] = Field(default_factory=dict)
    confirmed_plan_digest: str | None = Field(default=None, min_length=1, max_length=128)
    auto_confirm_digest: bool = True
    collect_immediately: bool = True
    conversation_id: str | None = Field(default=None, max_length=64)
    turn_id: str | None = Field(default=None, max_length=64)


def _require_native_bridge(request: Request) -> NativeExecutionBridge:
    bridge = getattr(request.app.state, "native_bridge", None)
    if bridge is None:
        raise HTTPException(
            status_code=503,
            detail="Native execution bridge is not initialized on this server instance.",
        )
    if not is_native_mode_enabled(
        native_flag=bool(getattr(request.app.state, "native_enabled", True)),
        headers=request.headers,
    ):
        raise HTTPException(
            status_code=403,
            detail="Native execution is disabled for this request.",
        )
    return bridge


def _validate_run_id(run_id: str) -> str:
    if not _RUN_ID_RE.fullmatch(run_id):
        raise HTTPException(status_code=404, detail="Native run not found.")
    return run_id


def build_native_router() -> APIRouter:
    router = APIRouter(prefix="/native", tags=["native-execution"])

    @router.get("/algorithms")
    def native_algorithms(request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        items = {}
        for alg_id, adapter in sorted(bridge.adapters.items()):
            items[alg_id] = {
                "algorithm_id": alg_id,
                "mapper_registered": alg_id in bridge.mappers,
                "preflight": adapter.preflight(),
            }
        return {"native_enabled": True, "algorithms": items}

    @router.post("/preview")
    def native_preview(body: NativePreviewRequest, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        return preview_native_request(
            bridge,
            algorithm_id=body.algorithm_id,
            request_payload=body.request,
        )

    @router.post("/run")
    def native_run(body: NativeExecuteRequest, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        try:
            return execute_native_request(
                bridge,
                algorithm_id=body.algorithm_id,
                request_payload=body.request,
                confirmed_plan_digest=body.confirmed_plan_digest,
                auto_confirm_digest=body.auto_confirm_digest,
                collect_immediately=body.collect_immediately,
                conversation_id=body.conversation_id,
                turn_id=body.turn_id,
                native_flag=bool(getattr(request.app.state, "native_enabled", True)),
                headers=request.headers,
            )
        except NativeConflict as exc:
            raise HTTPException(status_code=409, detail=str(exc)) from None
        except NativeValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None
        except NativeNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None

    @router.get("/runs")
    def native_list_runs(request: Request, limit: int = 50) -> list[dict[str, Any]]:
        bridge = _require_native_bridge(request)
        return bridge.store.list_runs(limit=limit)

    @router.get("/runs/{run_id}")
    def native_get_run(run_id: str, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        _validate_run_id(run_id)
        try:
            return bridge.store.get_run(run_id)
        except NativeNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None

    @router.post("/runs/{run_id}/poll")
    def native_poll_run(run_id: str, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        _validate_run_id(run_id)
        try:
            return bridge.poll_run(run_id)
        except NativeNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None

    @router.post("/runs/{run_id}/collect")
    def native_collect_run(run_id: str, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        _validate_run_id(run_id)
        try:
            return bridge.collect_run(run_id)
        except NativeNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None
        except NativeValidationError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from None

    @router.post("/runs/{run_id}/cancel")
    def native_cancel_run(run_id: str, request: Request) -> dict[str, Any]:
        bridge = _require_native_bridge(request)
        _validate_run_id(run_id)
        try:
            return bridge.cancel_run(run_id)
        except NativeNotFound as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from None

    return router
