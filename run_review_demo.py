"""Offline job lifecycle demonstration; no API calls or scientific execution."""
import json
from dataclasses import asdict

from core.pipeline import PipelineResult
from core.review_jobs import ResourceRegistration, ResourceReviewRegistry, ReviewJobService


def main() -> None:
    # Use a synthetic input-contract fixture, not a real scientific resource.
    request = {
        "schema_version": "1.0", "algorithm_id": "rl_diffusion", "operation": "sample",
        "parameters": {}, "inputs": {"model_ref": "demo_metadata_only"}, "unresolved": [],
    }
    preview = PipelineResult("review_preview_only", request,
                             ("Native compatibility is unverified.",))
    registry = ResourceReviewRegistry()
    registry.register(ResourceRegistration("demo_metadata_only", "rl_diffusion", "model_ref"))
    service = ReviewJobService(registry)
    job = service.submit(preview)
    print(json.dumps(asdict(job), indent=2))
    print(json.dumps(asdict(service.run_mock(job.job_id)), indent=2))


if __name__ == "__main__":
    main()
