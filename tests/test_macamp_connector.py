"""Tests for the MAC-AMP service client, adapter, and request mapper."""
from __future__ import annotations

import json
import math
import tempfile
import threading
import unittest
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

from core.macamp_service import MacAmpClient, MacAmpCredentials, MacAmpServiceError, parse_macamp_link
from core.native_execution import (
    MIN_MAC_CHECKPOINT_BYTES,
    MacAmpAdapter,
    NativeExecutionBridge,
    NativeSettings,
    NativeValidationError,
)
from core.native_mapping import map_mac_amp

TOKEN = "tok_test_abc123"
KEY = "sk-test-secret-key-999999999999999"
GOOD_ROWS = [
    {
        "sequence": "KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQAATFAIRK",
        "mic_um": 3.2,
        "scores": {"activity": 0.9, "amp": 0.8, "safety": 0.1, "structure": 0.75},
    },
    {
        "sequence": "GIGKFLHSAKKFGKAFVGEIMNS",
        "mic_um": 4.5,
        "scores": {"activity": 0.88, "amp": 0.91, "safety": 0.2, "structure": 0.8},
    },
]


class FakeMacAmp:
    """In-process loopback HTTP server mirroring MAC-AMP's routes and auth headers."""

    def __init__(
        self,
        *,
        preview: bool = False,
        ready: bool = True,
        states: list[str] | None = None,
        message: str | None = None,
        parse_override: dict[str, Any] | None = None,
        rows_override: list[dict[str, Any]] | None = None,
        redirect_next: bool = False,
    ) -> None:
        self.preview = preview
        self.ready = ready
        self.states = list(states or ["running", "complete"])
        self.message = message
        self.parse_override = parse_override
        self.rows_override = rows_override
        self.redirect_next = redirect_next
        self.requests: list[tuple[str, str, Any, dict[str, str]]] = []
        self._poll_idx = 0
        self._started_jobs: list[str] = []
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format: str, *args: Any) -> None:
                return

            def _send(self, code: int, payload: dict[str, Any]) -> None:
                body = json.dumps(payload).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)

            def _handle(self, method: str) -> None:
                length = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(length).decode("utf-8") if length else ""
                body = json.loads(raw) if raw else None
                outer.requests.append((method, self.path, body, {k.lower(): v for k, v in self.headers.items()}))

                if outer.redirect_next:
                    self.send_response(302)
                    self.send_header("Location", "/api/info")
                    self.end_headers()
                    return

                auth = self.headers.get("Authorization")
                if auth != f"Bearer {TOKEN}":
                    self._send(401, {"detail": "Unauthorized"})
                    return
                if method == "POST" and self.headers.get("X-MAC-AMP") != "1":
                    self._send(403, {"detail": "Missing X-MAC-AMP header"})
                    return

                if method == "GET" and self.path == "/api/info":
                    self._send(
                        200,
                        {
                            "preview": outer.preview,
                            "model": "gpt-test",
                            "readiness": {"ready": outer.ready, "missing": [] if outer.ready else ["weights"]},
                            "defaults": {
                                "score_contract": "fixed_v5_um_activity083",
                                "thresholds": {"activity": 0.83, "amp": 0.7, "safety": 0.3, "structure": 0.7},
                            },
                        },
                    )
                    return

                if method == "POST" and self.path == "/api/parse":
                    if outer.parse_override is not None:
                        self._send(200, outer.parse_override)
                        return
                    self._send(
                        200,
                        {
                            "task_id": "task_1",
                            "task": {"count": 2, "max_length": 40, "target": "E. coli"},
                        },
                    )
                    return

                if method == "POST" and self.path == "/api/jobs":
                    outer._started_jobs.append("job1")
                    self._send(200, {"job_id": "job1", "state": "running"})
                    return

                if method == "GET" and self.path == "/api/jobs/job1":
                    idx = min(outer._poll_idx, len(outer.states) - 1)
                    outer._poll_idx += 1
                    st = outer.states[idx]
                    payload: dict[str, Any] = {"job_id": "job1", "state": st, "preview": outer.preview}
                    if outer.message:
                        payload["message"] = outer.message
                    self._send(200, payload)
                    return

                if method == "POST" and self.path == "/api/jobs/job1/cancel":
                    self._send(200, {"job_id": "job1", "state": "cancelled"})
                    return

                if method == "GET" and self.path == "/api/jobs/job1/results":
                    rows = outer.rows_override if outer.rows_override is not None else GOOD_ROWS
                    self._send(200, {"job_id": "job1", "preview": outer.preview, "rows": rows})
                    return

                if method == "GET" and self.path == "/api/jobs/job1/usage":
                    self._send(200, {"input_tokens": 1200, "output_tokens": 300, "cached_input_tokens": 0})
                    return

                self._send(404, {"detail": "Not found"})

            def do_GET(self) -> None:
                self._handle("GET")

            def do_POST(self) -> None:
                self._handle("POST")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        self.link = f"http://127.0.0.1:{self.port}/#access_token={TOKEN}"
        self._thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self._thread.start()

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


class MacAmpConnectorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.servers: list[FakeMacAmp] = []

    def tearDown(self) -> None:
        for srv in self.servers:
            srv.close()

    def start_fake(self, **kwargs: Any) -> FakeMacAmp:
        srv = FakeMacAmp(**kwargs)
        self.servers.append(srv)
        return srv

    def make_bridge(self, root: Path, creds: MacAmpCredentials, *, timeout: float = 3600.0) -> NativeExecutionBridge:
        settings = NativeSettings(
            runs_dir=root / "runs",
            db_path=root / "native.sqlite3",
            mac_config=creds,
            mac_timeout_seconds=timeout,
            lock_path=root / "runs" / ".lock",
        )
        adapter = MacAmpAdapter(settings, poll_interval=0.0, sleep=lambda s: None)
        return NativeExecutionBridge(settings, adapters={"mac_amp": adapter})

    def request(self, count: int = 2) -> dict[str, Any]:
        return {
            "schema_version": "1.0",
            "algorithm_id": "mac_amp",
            "operation": "peptide_generation",
            "parameters": {"target_organism": "E. coli", "num_samples": count, "max_length": 40},
            "inputs": {"model_ref": "local-service:mac_amp"},
        }

    def run_once(self, bridge: NativeExecutionBridge, count: int = 2) -> dict[str, Any]:
        mapping = bridge.map_request("mac_amp", self.request(count))
        self.assertTrue(mapping.runnable, mapping.blockers)
        run = bridge.start_run(
            algorithm_id="mac_amp",
            request_payload=self.request(count),
            confirmed_plan_digest=mapping.digest(),
            run_id=str(uuid.uuid4()),
        )
        self.assertEqual(bridge.poll_run(run["run_id"])["state"], "RUNNING")  # finished work awaits collection
        return bridge.collect_run(run["run_id"])

    def test_full_run_is_verified_and_authenticated(self) -> None:
        fake = self.start_fake()
        with tempfile.TemporaryDirectory() as tmp:
            creds = MacAmpCredentials(link=fake.link, api_key=KEY)
            with self.make_bridge(Path(tmp), creds) as bridge:
                done = self.run_once(bridge)
                self.assertEqual(done["state"], "COMPLETE_VERIFIED")
                self.assertEqual(len(done["result"]["rows"]), 2)
                self.assertTrue(Path(done["result"]["artifact_path"]).is_file())
                self.assertEqual(
                    done["provenance"]["api_usage"],
                    {"input_tokens": 1200, "output_tokens": 300, "cached_input_tokens": 0},
                )
                self.assertEqual(done["provenance"]["job_id"], "job1")
                for method, path, _, headers in fake.requests:
                    self.assertEqual(headers.get("authorization"), f"Bearer {TOKEN}", path)
                    if method == "POST":
                        self.assertEqual(headers.get("x-mac-amp"), "1", path)

    def test_mismatched_parse_starts_nothing(self) -> None:
        fake = self.start_fake(
            parse_override={"task_id": "task_1", "task": {"count": 99, "max_length": 40, "target": "E. coli"}}
        )
        with tempfile.TemporaryDirectory() as tmp:
            creds = MacAmpCredentials(link=fake.link, api_key=KEY)
            with self.make_bridge(Path(tmp), creds) as bridge:
                mapping = bridge.map_request("mac_amp", self.request())
                with self.assertRaises(NativeValidationError):
                    bridge.start_run(
                        algorithm_id="mac_amp",
                        request_payload=self.request(),
                        confirmed_plan_digest=mapping.digest(),
                    )
                self.assertEqual(fake._started_jobs, [])

    def test_failed_job_is_recorded_as_failed_with_server_message(self) -> None:
        fake = self.start_fake(states=["running", "failed"], message="CUDA OOM")
        with tempfile.TemporaryDirectory() as tmp:
            creds = MacAmpCredentials(link=fake.link, api_key=KEY)
            with self.make_bridge(Path(tmp), creds) as bridge:
                mapping = bridge.map_request("mac_amp", self.request())
                with self.assertRaises(NativeValidationError) as ctx:
                    bridge.start_run(
                        algorithm_id="mac_amp",
                        request_payload=self.request(),
                        confirmed_plan_digest=mapping.digest(),
                    )
                self.assertIn("CUDA OOM", str(ctx.exception))

    def test_timeout_cancels_the_job(self) -> None:
        fake = self.start_fake(states=["running", "running", "running"])
        with tempfile.TemporaryDirectory() as tmp:
            creds = MacAmpCredentials(link=fake.link, api_key=KEY)
            with self.make_bridge(Path(tmp), creds, timeout=0.0) as bridge:
                mapping = bridge.map_request("mac_amp", self.request())
                with self.assertRaises(NativeValidationError) as ctx:
                    bridge.start_run(
                        algorithm_id="mac_amp",
                        request_payload=self.request(),
                        confirmed_plan_digest=mapping.digest(),
                    )
                self.assertIn("cancelled", str(ctx.exception))
                self.assertTrue(any(m == "POST" and p.endswith("/cancel") for m, p, _, _ in fake.requests))

    def test_bad_results_fail_verification(self) -> None:
        cases = {
            "wrong count": [GOOD_ROWS[0]],
            "too long": [{"sequence": "A" * 41, "scores": GOOD_ROWS[0]["scores"]}],
            "non amino acid": [{"sequence": "INVALID123", "scores": GOOD_ROWS[0]["scores"]}],
            "nan score": [{"sequence": "ACDEF", "scores": {"activity": math.nan, "amp": 0.8, "safety": 0.1, "structure": 0.7}}],
        }
        for label, bad_rows in cases.items():
            with self.subTest(label):
                fake = self.start_fake(rows_override=bad_rows)
                with tempfile.TemporaryDirectory() as tmp:
                    creds = MacAmpCredentials(link=fake.link, api_key=KEY)
                    with self.make_bridge(Path(tmp), creds) as bridge:
                        done = self.run_once(bridge)
                        self.assertEqual(done["state"], "FAILED")
                        self.assertEqual(done["error_code"], "RESULT_VERIFICATION_FAILED")

    def test_preflight_refuses_preview_unready_and_missing_credentials(self) -> None:
        fake_preview = self.start_fake(preview=True)
        fake_unready = self.start_fake(ready=False)
        with tempfile.TemporaryDirectory() as tmp:
            with self.make_bridge(Path(tmp), MacAmpCredentials()) as b_empty:
                self.assertFalse(b_empty.adapters["mac_amp"].preflight()["ready"])
            with self.make_bridge(Path(tmp), MacAmpCredentials(link=fake_preview.link, api_key=KEY)) as b_prev:
                pre = b_prev.adapters["mac_amp"].preflight()
                self.assertFalse(pre["ready"])
                self.assertIn("preview", pre["reason"])
            with self.make_bridge(Path(tmp), MacAmpCredentials(link=fake_unready.link, api_key=KEY)) as b_unready:
                pre = b_unready.adapters["mac_amp"].preflight()
                self.assertFalse(pre["ready"])
                self.assertIn("weights", pre["reason"])

    def test_preflight_reports_unreachable_service_without_raising(self) -> None:
        creds = MacAmpCredentials(link=f"http://127.0.0.1:1/#access_token={TOKEN}", api_key=KEY)
        with tempfile.TemporaryDirectory() as tmp:
            with self.make_bridge(Path(tmp), creds) as bridge:
                pre = bridge.adapters["mac_amp"].preflight()
                self.assertFalse(pre["ready"])
                self.assertIn("Could not reach", pre["reason"])

    def test_wrong_token_is_a_clear_error(self) -> None:
        fake = self.start_fake()
        creds = MacAmpCredentials(link=f"http://127.0.0.1:{fake.port}/#access_token=wrong_tok", api_key=KEY)
        with tempfile.TemporaryDirectory() as tmp:
            with self.make_bridge(Path(tmp), creds) as bridge:
                pre = bridge.adapters["mac_amp"].preflight()
                self.assertFalse(pre["ready"])
                self.assertIn("401/403", pre["reason"])

    def test_client_does_not_follow_redirects(self) -> None:
        fake = self.start_fake(redirect_next=True)
        client = MacAmpClient(MacAmpCredentials(link=fake.link, api_key=KEY))
        with self.assertRaises(MacAmpServiceError) as ctx:
            client.call("GET", "/api/info")
        self.assertIn("redirect", str(ctx.exception))

    def test_link_parsing_rejects_unsafe_links(self) -> None:
        for bad in (
            "",
            "https://127.0.0.1:8766/#access_token=abc",
            "http://example.com:8766/#access_token=abc",
            "http://127.0.0.1:8766/",
            "http://127.0.0.1:8766/?x=1#access_token=abc",
        ):
            with self.assertRaises(ValueError, msg=bad):
                parse_macamp_link(bad)

    def test_credentials_never_show_secrets(self) -> None:
        creds = MacAmpCredentials(link=f"http://127.0.0.1:8766/#access_token={TOKEN}", api_key=KEY)
        self.assertNotIn(TOKEN, repr(creds))
        self.assertNotIn(KEY, repr(creds))
        scrubbed = creds.scrub(f"err token={TOKEN} key={KEY} access_token={TOKEN}")
        self.assertNotIn(TOKEN, scrubbed)
        self.assertNotIn(KEY, scrubbed)

    def test_checkpoint_in_package_dir_is_verified_when_configured(self) -> None:
        fake = self.start_fake()
        with tempfile.TemporaryDirectory() as tmp:
            pkg = Path(tmp) / "MAC-AMP"
            ckpt = pkg / "checkpoints" / "pretrained" / "pytorch_model.bin"
            ckpt.parent.mkdir(parents=True)
            ckpt.write_bytes(b"small lfs pointer")
            creds = MacAmpCredentials(link=fake.link, api_key=KEY, package_dir=pkg)
            with self.make_bridge(Path(tmp), creds) as bridge:
                pre = bridge.adapters["mac_amp"].preflight()
                self.assertFalse(pre["ready"])
                self.assertIn("LFS", pre["reason"])

            with ckpt.open("wb") as f:
                f.seek(MIN_MAC_CHECKPOINT_BYTES - 1)
                f.write(b"\x00")
            with self.make_bridge(Path(tmp), creds) as bridge:
                pre = bridge.adapters["mac_amp"].preflight()
                self.assertTrue(pre["ready"], pre)
                self.assertEqual(pre["checkpoint_bytes"], MIN_MAC_CHECKPOINT_BYTES)

    def test_mapper_accepts_interpreter_spellings(self) -> None:
        m = map_mac_amp({"parameters": {"num_samples": 4, "max_seq_len": 30, "target_organism": "Escherichia coli"}})
        self.assertTrue(m.runnable, m.blockers)
        self.assertEqual(m.native_request["task"], {"count": 4, "max_length": 30, "target": "E. coli"})

    def test_mapper_refuses_conflicts_and_unhonourable_settings(self) -> None:
        for params in (
            {"num_samples": 2, "count": 5, "target": "E. coli"},
            {"num_samples": 2, "target": "E. coli", "batch_size": 16},
            {"num_samples": 2, "target": "E. coli", "real_epoch": 10},
        ):
            with self.subTest(params):
                m = map_mac_amp({"parameters": params})
                self.assertFalse(m.runnable)

    def test_mapper_still_requires_reference_for_other_organisms(self) -> None:
        m = map_mac_amp({"parameters": {"num_samples": 2, "target": "S. aureus"}})
        self.assertFalse(m.runnable)
        self.assertTrue(any("E. coli" in b for b in m.blockers))


if __name__ == "__main__":
    unittest.main()
