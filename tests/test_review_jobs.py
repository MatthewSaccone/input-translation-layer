"""Offline regression tests for resource review and simulated job management."""
import pytest

from core.pipeline import PipelineResult
from core.review_jobs import ResourceRegistration, ResourceReviewRegistry, ReviewJobService


def preview(**overrides):
    request = {"schema_version": "1.0", "algorithm_id": "rl_diffusion", "operation": "sample",
               "parameters": {}, "inputs": {"model_ref": "fixture"}, "unresolved": []}
    request.update(overrides)
    return PipelineResult("review_preview_only", request, ("Native mapping unverified",))


def service():
    registry = ResourceReviewRegistry()
    registry.register(ResourceRegistration("fixture", "rl_diffusion", "model_ref"))
    return ReviewJobService(registry)


def test_mock_lifecycle_and_no_scientific_output():
    jobs = service()
    queued = jobs.submit(preview())
    assert queued.status == "queued_mock"
    completed = jobs.run_mock(queued.job_id)
    assert completed.events == ["submitted", "queued_mock", "running_mock", "completed_mock"]
    assert completed.result["scientific_output"] is False
    assert completed.execution_ready is False
    assert "Native mapping unverified" in completed.warnings


def test_unregistered_reference_blocks():
    jobs = ReviewJobService()
    job = jobs.submit(preview())
    assert job.status == "blocked"
    assert "Unregistered reference" in job.issues[0]
    with pytest.raises(ValueError):
        jobs.run_mock(job.job_id)


def test_wrong_resource_role_blocks():
    registry = ResourceReviewRegistry()
    registry.register(ResourceRegistration("fixture", "rl_diffusion", "training_dataset_ref"))
    assert ReviewJobService(registry).submit(preview()).status == "blocked"


def test_invalid_request_blocks():
    job = service().submit(preview(inputs={}))
    assert job.status == "blocked"
    assert not job.execution_ready


def test_rejected_adapter_blocks():
    job = service().submit(PipelineResult("adapter_rejected", preview().request, ("Rejected",)))
    assert job.status == "blocked"
    assert "Rejected" in job.issues


def test_completed_job_cannot_run_twice():
    jobs = service()
    job = jobs.submit(preview())
    jobs.run_mock(job.job_id)
    with pytest.raises(ValueError):
        jobs.run_mock(job.job_id)


def test_snapshots_are_independent():
    jobs = service()
    job = jobs.submit(preview())
    job.events.clear()
    job.execution_ready = True
    assert jobs.get(job.job_id).events == ["submitted", "queued_mock"]
    assert not jobs.list_jobs()[0].execution_ready


def test_conflicting_registration_is_rejected():
    registry = ResourceReviewRegistry()
    registry.register(ResourceRegistration("fixture", "rl_diffusion", "model_ref"))
    with pytest.raises(ValueError):
        registry.register(ResourceRegistration("fixture", "mac_amp", "model_ref"))


def test_invalid_registration_is_rejected():
    with pytest.raises(ValueError):
        ResourceRegistration("", "rl_diffusion", "model_ref")


def test_existing_pipeline_result_can_enter_mock_lifecycle():
    # Exercise the real interpretation/validation/review dispatch with a fake
    # provider. No external API, model files, or scientific jobs are involved.
    from core.natural_language_pipeline import prepare_from_prompt
    from tests.test_natural_language_pipeline import FakeProvider

    translated = prepare_from_prompt(
        "Demo request",
        provider=FakeProvider(algorithm_id="rl_diffusion", operation="sample",
                              target_organism=None),
        trusted_inputs={"model_ref": "fixture"},
    )
    jobs = service()
    job = jobs.submit(translated.pipeline)
    assert job.status == "queued_mock"
    assert jobs.run_mock(job.job_id).execution_ready is False
