"""Offline job lifecycle demonstration; no API calls or scientific execution."""
import argparse
import json
from pathlib import Path
from dataclasses import asdict

from core.pipeline import PipelineResult
from core.review_jobs import ResourceRegistration, ResourceReviewRegistry, ReviewJobService
from core.review_storage import SQLiteReviewStore


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--database", type=Path, help="Persist review records in a local SQLite file")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--list", action="store_true", help="List saved jobs without creating one")
    mode.add_argument("--queue-only", action="store_true", help="Leave the synthetic demo job queued for API testing")
    args = parser.parse_args()
    if (args.list or args.queue_only) and args.database is None:
        parser.error("--list and --queue-only require --database")
    if args.database is not None:
        service = ReviewJobService(store=SQLiteReviewStore(args.database))
    else:
        service = ReviewJobService(ResourceReviewRegistry())
    if args.list:
        print(json.dumps([asdict(job) for job in service.list_jobs()], indent=2))
        return
    # Use a synthetic input-contract fixture, not a real scientific resource.
    request = {
        "schema_version": "1.0", "algorithm_id": "rl_diffusion", "operation": "sample",
        "parameters": {}, "inputs": {"model_ref": "demo_metadata_only"}, "unresolved": [],
    }
    preview = PipelineResult("review_preview_only", request,
                             ("Native compatibility is unverified.",))
    service.registry.register(ResourceRegistration("demo_metadata_only", "rl_diffusion", "model_ref"))
    job = service.submit(preview)
    print(json.dumps(asdict(job), indent=2))
    if not args.queue_only:
        print(json.dumps(asdict(service.run_mock(job.job_id)), indent=2))


if __name__ == "__main__":
    main()
