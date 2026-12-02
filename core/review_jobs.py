"""Local job lifecycle scaffold for non-executing input reviews.

This module checks logical resource registrations and demonstrates job status
transitions. It never opens model files, launches subprocesses, or produces
scientific results. Native compatibility remains an independent owner review.
"""
from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass, field
from typing import Any, Mapping, TYPE_CHECKING

if TYPE_CHECKING:
    from core.review_storage import SQLiteReviewStore
from uuid import uuid4

from core.pipeline import PipelineResult
from core.validator import validate_translation_request


@dataclass(frozen=True)
class ResourceRegistration:
    """Trusted application metadata, not a path or compatibility certificate."""

    reference: str
    algorithm_id: str
    input_field: str

    def __post_init__(self) -> None:
        # Reject empty metadata at the registration boundary.
        for value in (self.reference, self.algorithm_id, self.input_field):
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Registration fields must be non-empty strings")


class ResourceReviewRegistry:
    """Catalog of declared resource identifiers; optionally persisted locally."""

    def __init__(self, store: SQLiteReviewStore | None = None) -> None:
        self._store = store
        self._entries: dict[str, ResourceRegistration] = {}

    def register(self, entry: ResourceRegistration) -> None:
        if self._store is not None:
            self._store.register(entry)
            return
        # Do not silently replace an existing registration with different metadata.
        existing = self._entries.get(entry.reference)
        if existing is not None and existing != entry:
            raise ValueError("Resource reference already has different metadata")
        self._entries[entry.reference] = entry

    def check(self, algorithm_id: str, inputs: Mapping[str, str]) -> tuple[str, ...]:
        """Check reference identity and role without opening any resource files."""
        issues = []
        for input_field, reference in inputs.items():
            entry = (self._store.get_resource(reference) if self._store is not None
                     else self._entries.get(reference))
            if entry is None:
                issues.append(f"Unregistered reference for {input_field}")
            elif (entry.algorithm_id, entry.input_field) != (algorithm_id, input_field):
                issues.append(f"Registration does not match algorithm or role for {input_field}")
        return tuple(issues)


@dataclass
class ReviewJob:
    """Status and evidence for one simulated job; never a scientific result."""

    job_id: str
    status: str
    algorithm_id: str | None = None
    operation: str | None = None
    issues: tuple[str, ...] = ()
    warnings: tuple[str, ...] = ()
    events: list[str] = field(default_factory=list)
    result: dict[str, Any] | None = None
    execution_ready: bool = False


class ReviewJobService:
    """Synchronous, local-only simulation of a job management interface."""

    # Only the established non-executing statuses can enter a simulation.
    _PREVIEW_STATUSES = frozenset({
        "config_preview_unverified", "resources_found_not_execution_verified",
        "review_preview_only",
    })

    def __init__(self, registry: ResourceReviewRegistry | None = None, *,
                 store: SQLiteReviewStore | None = None) -> None:
        if store is not None and registry is not None:
            raise ValueError("Use the store-backed registry created by the service")
        self._store = store
        self.registry = registry if registry is not None else ResourceReviewRegistry(store)
        self._jobs: dict[str, ReviewJob] = {}

    def submit(self, preview: PipelineResult) -> ReviewJob:
        """Review an existing pipeline result and queue a mock job if eligible."""
        return self._save_new(self.prepare_job(preview))

    def prepare_job(self, preview: PipelineResult) -> ReviewJob:
        """Build a validated mock record without persisting it."""
        report = validate_translation_request(preview.request)
        job = ReviewJob(job_id=uuid4().hex, status="submitted", events=["submitted"])
        # Never allow invalid or adapter-rejected requests into the mock queue.
        if not report.valid or preview.status not in self._PREVIEW_STATUSES:
            job.status = "blocked"
            job.issues = tuple(dict.fromkeys((*report.errors, *preview.issues))) or (
                "No accepted non-executing preview is available.",
            )
            job.events.append("blocked")
            return job

        job.algorithm_id = report.request["algorithm_id"]
        job.operation = report.request["operation"]
        job.issues = self.registry.check(job.algorithm_id, report.request["inputs"])
        # Preserve adapter blockers as review warnings. A mock success must never
        # erase the fact that real scientific readiness remains unverified.
        job.warnings = tuple(dict.fromkeys((*preview.issues, *preview.warnings,
            "Native compatibility and scientific execution remain unverified.")))
        if job.issues:
            job.status = "blocked"
        else:
            job.status = "queued_mock"
        job.events.append(job.status)
        return job

    def _save_new(self, job: ReviewJob) -> ReviewJob:
        if self._store is not None:
            self._store.insert_job(job)
        else:
            self._jobs[job.job_id] = job
        return deepcopy(job)

    def run_mock(self, job_id: str) -> ReviewJob:
        """Advance a queued job using synthetic status-only output."""
        job = self.get(job_id) if self._store is not None else self._jobs[job_id]
        if job.status != "queued_mock":
            raise ValueError("Only queued mock jobs can run")
        job.status = "running_mock"
        job.events.append(job.status)
        # This fixed result is deliberately unrelated to any scientific input.
        job.result = {"kind": "synthetic_review", "scientific_output": False,
                      "message": "Mock lifecycle completed; no model was invoked."}
        job.status = "completed_mock"
        job.events.append(job.status)
        if self._store is not None:
            self._store.complete_mock(job)
        return deepcopy(job)

    def cancel_mock(self, job_id: str) -> ReviewJob:
        """Cancel only a queued simulation; no worker or native process exists."""
        if self._store is not None:
            return self._store.cancel_mock(job_id)
        job = self._jobs[job_id]
        if job.status != 'queued_mock':
            raise ValueError('Only queued mock jobs can be cancelled')
        job.status = 'cancelled_mock'
        job.events.append(job.status)
        return deepcopy(job)

    def get(self, job_id: str) -> ReviewJob:
        # Copies prevent callers from modifying the service's internal records.
        if self._store is not None:
            return self._store.get_job(job_id)
        return deepcopy(self._jobs[job_id])

    def list_jobs(self) -> list[ReviewJob]:
        if self._store is not None:
            return self._store.list_jobs()
        return [deepcopy(job) for job in self._jobs.values()]
