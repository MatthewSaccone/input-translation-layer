"""Application-level runner for executing native scientific algorithms.

Native execution is enabled by default for integrated algorithms (`rl_diffusion`,
`mac_amp`) and connects directly to each algorithm's registered adapter in
`NativeExecutionBridge`, while preserving existing mock/preview tables and
`execution_ready: false` guarantees on legacy mock endpoints.
"""
from __future__ import annotations

from typing import Any, Mapping

from core.native_execution import (
    NativeConflict,
    NativeExecutionBridge,
    NativeValidationError,
)


def is_native_mode_enabled(
    *,
    native_flag: bool = True,
    headers: Mapping[str, str] | None = None,
) -> bool:
    if headers:
        lowered = {str(k).lower(): str(v).strip().lower() for k, v in headers.items()}
        mode = lowered.get("x-review-mode")
        if mode == "native":
            return True
        if mode in {"mock", "demo", "inventory", "notes", "reference", "disabled", "off"}:
            return bool(native_flag)
    return bool(native_flag)


def preview_native_request(
    bridge: NativeExecutionBridge,
    *,
    algorithm_id: str,
    request_payload: Mapping[str, Any],
) -> dict[str, Any]:
    mapping = bridge.map_request(algorithm_id, request_payload)
    adapter = bridge.adapters.get(algorithm_id)
    preflight = adapter.preflight() if adapter is not None else {
        "ready": False,
        "reason": f"No native adapter registered for '{algorithm_id}'.",
    }
    return {
        "execution_kind": "native_scientific",
        "algorithm_id": mapping.algorithm_id,
        "operation": mapping.operation,
        "runnable": mapping.runnable and bool(preflight.get("ready", False)),
        "adapter_registered": adapter is not None,
        "preflight": preflight,
        "plan_digest": mapping.digest() if mapping.runnable else None,
        "native_request": mapping.native_request,
        "blockers": list(mapping.blockers),
        "notes": list(mapping.notes),
        "limits": mapping.limits,
    }


def execute_native_request(
    bridge: NativeExecutionBridge,
    *,
    algorithm_id: str,
    request_payload: Mapping[str, Any],
    confirmed_plan_digest: str | None = None,
    auto_confirm_digest: bool = True,
    collect_immediately: bool = True,
    conversation_id: str | None = None,
    turn_id: str | None = None,
    native_flag: bool = True,
    headers: Mapping[str, str] | None = None,
) -> dict[str, Any]:
    """Execute a mapped native algorithm request end-to-end via its registered adapter."""
    if not is_native_mode_enabled(native_flag=native_flag, headers=headers):
        raise NativeValidationError("Native execution is disabled.")

    if algorithm_id not in bridge.adapters:
        raise NativeValidationError(f"No native adapter registered for algorithm '{algorithm_id}'.")

    mapping = bridge.map_request(algorithm_id, request_payload)
    if not mapping.runnable or mapping.native_request is None:
        raise NativeValidationError("; ".join(mapping.blockers) or "Request is not runnable.")

    digest = confirmed_plan_digest
    if digest is None and auto_confirm_digest:
        digest = mapping.digest()
    if not digest:
        raise NativeConflict("Confirmed plan_digest is required before starting a run.")

    run_record = bridge.start_run(
        algorithm_id=algorithm_id,
        request_payload=request_payload,
        confirmed_plan_digest=digest,
        conversation_id=conversation_id,
        turn_id=turn_id,
    )

    if not collect_immediately:
        return run_record

    polled = bridge.poll_run(run_record["run_id"])
    if polled["state"] in {"FAILED", "CANCELLED", "LOST"}:
        return polled

    return bridge.collect_run(run_record["run_id"])
