"""MAC-AMP connector tests.

The fake service below enforces the same rules as mac_amp_app/server.py: every /api/ call needs
``Authorization: Bearer <token>`` and every POST needs ``X-MAC-AMP: 1``. It serves /api/info,
/api/parse, /api/jobs, /api/jobs/{id}, /api/jobs/{id}/results, /usage and /cancel. Nothing here
proves MAC-AMP's scientific output; it proves the connector speaks the server's protocol and
refuses anything it cannot verify.
"""
from __future__ import annotations

import json
import re
import tempfile
import threading
import uuid
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from core.macamp_service import MacAmpClient, MacAmpCredentials, MacAmpServiceError, parse_launch_link
from core.native_execution import (MIN_MAC_CHECKPOINT_BYTES, MacAmpAdapter, NativeExecutionBridge,
                                   NativeSettings, NativeValidationError)
from core.native_mapping import map_mac_amp

TOKEN = "tok-" + "a" * 24
KEY = "sk-test-" + "b" * 30
PROMPT = "Generate 2 AMP sequences with maximum length = 40 against E. coli"
GOOD_ROWS = [
    {"sequence": "KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQAATFAIRK", "scores": {"activity": .9, "amp": .8, "safety": .1, "structure": .75}},
    {"sequence": "GIGKFLHSAKKFGKAFVGEIMNS", "scores": {"activity": .88, "amp": .91, "safety": .2, "structure": .8}, "mic_um": 2.1},
]


class FakeMacAmp:
    def __init__(self, **opts):
        self.opts = {"preview": False, "ready": True, "states": ["running", "running", "complete"],
                     "rows": GOOD_ROWS, "parse_count": None, "message": "", **opts}
        self.requests: list[tuple[str, str, dict, dict]] = []
        self.polls = 0
        self.cancelled = False
        outer = self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def _send(self, code, body, headers=None):
                data = json.dumps(body).encode()
                self.send_response(code)
                for k, v in (headers or {}).items():
                    self.send_header(k, v)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def _handle(self, method):
                n = int(self.headers.get("Content-Length") or 0)
                body = json.loads(self.rfile.read(n)) if n else {}
                outer.requests.append((method, self.path, body, {k.lower(): v for k, v in self.headers.items()}))
                if self.path == "/redirect":
                    return self._send(302, {}, {"Location": "/api/info"})
                if self.path.startswith("/api/"):
                    if self.headers.get("Authorization") != f"Bearer {TOKEN}":
                        return self._send(401, {"detail": "Open the launch link to connect"})
                    if method == "POST" and self.headers.get("X-MAC-AMP") != "1":
                        return self._send(403, {"detail": "Missing X-MAC-AMP header"})
                self._route(method, body)

            def _route(self, method, body):
                o, path = outer.opts, self.path
                if path == "/api/info" and method == "GET":
                    return self._send(200, {"preview": o["preview"], "model": "gpt-test", "active_job": None,
                                            "defaults": {"thresholds": {"activity": .83, "amp": .7, "safety": .3, "structure": .7},
                                                         "score_contract": "fixed_v5_um_activity083"},
                                            "readiness": {"ready": o["ready"], "missing": [] if o["ready"] else ["omegafold"]}})
                if path == "/api/parse" and method == "POST":
                    m = re.fullmatch(r"Generate (\d+) AMP sequences with maximum length = (\d+) against (.+)", body.get("prompt", ""))
                    if not m or body.get("api_key") != KEY:
                        return self._send(400, {"detail": "bad parse"})
                    count = o["parse_count"] or int(m[1])
                    return self._send(200, {"task_id": "t1", "task": {"count": count, "max_length": int(m[2]), "target": m[3]}})
                if path == "/api/jobs" and method == "POST":
                    if body.get("task_id") != "t1" or body.get("reference_id") != "builtin" or body.get("api_key") != KEY:
                        return self._send(400, {"detail": "bad job"})
                    return self._send(200, {"job_id": "job1"})
                if path == "/api/jobs/job1" and method == "GET":
                    i = min(outer.polls, len(o["states"]) - 1)
                    outer.polls += 1
                    return self._send(200, {"state": o["states"][i], "preview": o["preview"], "message": o["message"]})
                if path == "/api/jobs/job1/results":
                    return self._send(200, {"rows": o["rows"], "preview": False})
                if path == "/api/jobs/job1/usage":
                    return self._send(200, {"input_tokens": 1200, "output_tokens": 300, "cached_input_tokens": 0})
                if path == "/api/jobs/job1/cancel" and method == "POST":
                    outer.cancelled = True
                    return self._send(200, {"state": "cancelled"})
                self._send(404, {"detail": "not found"})

            def do_GET(self):
                self._handle("GET")

            def do_POST(self):
                self._handle("POST")

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_address[1]
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    @property
    def link(self):
        return f"http://127.0.0.1:{self.port}/?prompt=x#access_token={TOKEN}"

    def close(self):
        self.server.shutdown()
        self.server.server_close()


class MacAmpConnectorTests(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.addCleanup(self._tmp.cleanup)

    def fake(self, **opts):
        f = FakeMacAmp(**opts)
        self.addCleanup(f.close)
        return f

    def bridge(self, fake, *, key=KEY, timeout=3600.0, clock=None, package_dir=None):
        creds = MacAmpCredentials(link=fake.link, api_key=key, package_dir=package_dir)
        settings = NativeSettings(runs_dir=self.root / "runs", db_path=self.root / "n.sqlite3", mac_config=creds,
                                  mac_timeout_seconds=timeout)
        kwargs = {"poll_interval": 0.0, "sleep": lambda s: None}
        if clock:
            kwargs["clock"] = clock
        bridge = NativeExecutionBridge(settings, adapters={"mac_amp": MacAmpAdapter(settings, **kwargs)})
        self.addCleanup(bridge.close)
        return bridge, creds

    def request(self, count=2):
        return {"parameters": {"count": count, "target": "E. coli"}}

    def run_once(self, bridge, count=2):
        mapping = bridge.map_request("mac_amp", self.request(count))
        run = bridge.start_run(algorithm_id="mac_amp", request_payload=self.request(count),
                               confirmed_plan_digest=mapping.digest(), conversation_id="c", turn_id="t", run_id=str(uuid.uuid4()))
        return run

    # -- end to end ----------------------------------------------------------------------------
    def test_full_run_is_verified_and_authenticated(self):
        fake = self.fake()
        bridge, creds = self.bridge(fake)
        self.assertTrue(bridge.adapters["mac_amp"].preflight()["ready"])
        run = self.run_once(bridge)
        self.assertEqual(bridge.poll_run(run["run_id"])["state"], "RUNNING")  # finished work awaits collection
        done = bridge.collect_run(run["run_id"])
        self.assertEqual(done["state"], "COMPLETE_VERIFIED")
        rows = done["result"]["rows"]
        self.assertEqual([r["sequence"] for r in rows], [g["sequence"] for g in GOOD_ROWS])
        self.assertEqual(rows[1]["mic_um"], 2.1)
        self.assertEqual(done["result"]["result_basis"], "in_silico_prediction")
        self.assertTrue(Path(done["result"]["artifact_path"]).exists())
        self.assertEqual(done["provenance"]["api_usage"], {"input_tokens": 1200, "output_tokens": 300, "cached_input_tokens": 0})
        self.assertEqual(done["provenance"]["job_id"], "job1")
        self.assertEqual(done["provenance"]["preflight"]["score_policy"]["score_contract"], "fixed_v5_um_activity083")
        # every call carried the token, every POST the header
        for method, path, _body, headers in fake.requests:
            self.assertEqual(headers.get("authorization"), f"Bearer {TOKEN}", path)
            if method == "POST":
                self.assertEqual(headers.get("x-mac-amp"), "1", path)
        # secrets are never stored
        stored = json.dumps(done, default=str) + (Path(done["result"]["artifact_path"]).read_text())
        self.assertNotIn(KEY, stored)
        self.assertNotIn(TOKEN, stored)

    def test_failed_job_is_recorded_as_failed_with_server_message(self):
        fake = self.fake(states=["running", "failed"], message="Run interrupted")
        bridge, _ = self.bridge(fake)
        with self.assertRaises(NativeValidationError) as ctx:
            self.run_once(bridge)
        self.assertIn("failed", str(ctx.exception))
        self.assertIn("Run interrupted", str(ctx.exception))
        rows = bridge.store._conn.execute("SELECT state FROM native_runs").fetchall()
        self.assertEqual([r[0] for r in rows], ["FAILED"])

    def test_timeout_cancels_the_job(self):
        fake = self.fake(states=["running"])
        ticks = iter(range(0, 10_000, 1000))
        bridge, _ = self.bridge(fake, timeout=2500.0, clock=lambda: float(next(ticks)))
        with self.assertRaises(NativeValidationError) as ctx:
            self.run_once(bridge)
        self.assertIn("cancelled", str(ctx.exception))
        self.assertTrue(fake.cancelled)

    # -- refusals -------------------------------------------------------------------------------
    def test_preflight_refuses_preview_unready_and_missing_credentials(self):
        for opts, text in (({"preview": True}, "non-preview"), ({"ready": False}, "not ready")):
            bridge, _ = self.bridge(self.fake(**opts))
            info = bridge.adapters["mac_amp"].preflight()
            self.assertFalse(info["ready"])
            self.assertIn(text, info["reason"])
        bridge, _ = self.bridge(self.fake(), key="")
        self.assertIn("API key", bridge.adapters["mac_amp"].preflight()["reason"])
        settings = NativeSettings(runs_dir=self.root / "r", db_path=self.root / "m.sqlite3", mac_config=MacAmpCredentials())
        self.assertIn("link", MacAmpAdapter(settings).preflight()["reason"])

    def test_preflight_reports_unreachable_service_without_raising(self):
        fake = self.fake()
        bridge, _ = self.bridge(fake)
        fake.close()
        info = bridge.adapters["mac_amp"].preflight()
        self.assertFalse(info["ready"])
        self.assertNotIn(TOKEN, info["reason"])

    def test_mismatched_parse_starts_nothing(self):
        fake = self.fake(parse_count=7)
        bridge, _ = self.bridge(fake)
        with self.assertRaises(NativeValidationError) as ctx:
            self.run_once(bridge)
        self.assertIn("Nothing was started", str(ctx.exception))
        self.assertFalse(any(p == "/api/jobs" for _m, p, _b, _h in fake.requests))

    def test_bad_results_fail_verification(self):
        bad = {
            "wrong count": GOOD_ROWS[:1],
            "bad residue": [GOOD_ROWS[0], {"sequence": "KWKLX", "scores": GOOD_ROWS[1]["scores"]}],
            "too long": [GOOD_ROWS[0], {"sequence": "K" * 41, "scores": GOOD_ROWS[1]["scores"]}],
            "missing score": [GOOD_ROWS[0], {"sequence": "GIGK", "scores": {"activity": .9}}],
            "nan score": [GOOD_ROWS[0], {"sequence": "GIGK", "scores": {**GOOD_ROWS[1]["scores"], "amp": float("nan")}}],
        }
        for name, rows in bad.items():
            with self.subTest(name):
                bridge, _ = self.bridge(self.fake(rows=rows))
                run = self.run_once(bridge)
                done = bridge.collect_run(run["run_id"])
                self.assertEqual(done["state"], "FAILED")
                self.assertEqual(done["error_code"], "RESULT_VERIFICATION_FAILED")
                self.assertIsNone(done.get("result"))

    def test_checkpoint_in_package_dir_is_verified_when_configured(self):
        pkg = self.root / "pkg"
        ckpt = pkg / "checkpoints" / "pretrained" / "pytorch_model.bin"
        ckpt.parent.mkdir(parents=True)
        ckpt.write_bytes(b"version https://git-lfs.github.com/spec/v1\n")
        bridge, _ = self.bridge(self.fake(), package_dir=pkg)
        self.assertIn("expected", bridge.adapters["mac_amp"].preflight()["reason"])
        with ckpt.open("wb") as f:
            f.seek(MIN_MAC_CHECKPOINT_BYTES - 1)
            f.write(b"\0")
        info = bridge.adapters["mac_amp"].preflight()
        self.assertTrue(info["ready"])
        self.assertEqual(info["checkpoint_bytes"], MIN_MAC_CHECKPOINT_BYTES)
        self.assertEqual(len(info["checkpoint_sha256"]), 64)

    # -- credentials and client ------------------------------------------------------------------
    def test_link_parsing_rejects_unsafe_links(self):
        self.assertEqual(parse_launch_link(f"http://127.0.0.1:8123/#access_token={TOKEN}"), ("http://127.0.0.1:8123", TOKEN))
        for bad in ("", "http://127.0.0.1:8123/", f"https://127.0.0.1:8123/#access_token={TOKEN}",
                    f"http://example.com:8123/#access_token={TOKEN}", f"http://user:pw@127.0.0.1:8123/#access_token={TOKEN}",
                    f"http://127.0.0.1/#access_token={TOKEN}", f"http://127.0.0.1.evil.com:80/#access_token={TOKEN}"):
            with self.subTest(bad):
                with self.assertRaises(ValueError):
                    parse_launch_link(bad)

    def test_credentials_never_show_secrets(self):
        creds = MacAmpCredentials(link=f"http://127.0.0.1:8123/#access_token={TOKEN}", api_key=KEY)
        self.assertNotIn(KEY, repr(creds))
        self.assertNotIn(TOKEN, repr(creds))
        self.assertEqual(creds.scrub(f"x {KEY} y {TOKEN}"), "x [hidden] y [hidden]")
        with self.assertRaises(ValueError):
            creds.set(api_key="has space")
        creds.set(api_key="")
        self.assertEqual(creds.status(), {"link_set": True, "key_set": False})
        creds.clear()
        self.assertEqual(creds.status(), {"link_set": False, "key_set": False})

    def test_client_does_not_follow_redirects(self):
        fake = self.fake()
        client = MacAmpClient(MacAmpCredentials(link=fake.link))
        with self.assertRaises(MacAmpServiceError):
            client.call("GET", "/redirect")
        self.assertEqual([p for _m, p, _b, _h in fake.requests], ["/redirect"])

    def test_wrong_token_is_a_clear_error(self):
        fake = self.fake()
        client = MacAmpClient(MacAmpCredentials(link=f"http://127.0.0.1:{fake.port}/#access_token=wrong-token"))
        with self.assertRaises(MacAmpServiceError) as ctx:
            client.call("GET", "/api/info")
        self.assertIn("401", str(ctx.exception))

    # -- mapper -----------------------------------------------------------------------------------
    def test_mapper_accepts_interpreter_spellings(self):
        for organism in ("Escherichia coli", "E.coli", "ecoli", "EC", "大肠杆菌"):
            with self.subTest(organism=organism):
                m = map_mac_amp({"parameters": {"num_samples": 4, "max_seq_len": 30, "target_organism": organism}})
                self.assertTrue(m.runnable, m.blockers)
                self.assertEqual(m.native_request["task"], {"count": 4, "max_length": 30, "target": "E. coli"})
                self.assertEqual(m.native_request["canonical_prompt"], "Generate 4 AMP sequences with maximum length = 30 against E. coli")
        m = map_mac_amp({"parameters": {"num_samples": 4, "target_organism": "E. coli"}})
        self.assertEqual(m.native_request["task"]["max_length"], 40)

    def test_mapper_refuses_conflicts_and_unhonourable_settings(self):
        base = {"num_samples": 4, "target_organism": "E. coli"}
        cases = {
            "conflict": ({**base, "count": 5}, "Conflicting values"),
            "length conflict": ({**base, "max_length": 20, "max_seq_len": 30}, "Conflicting values"),
            "batch": ({**base, "batch_size": 16}, "batch_size"),
            "temperature": ({**base, "temperature": 0.5}, "temperature"),
            "epochs": ({**base, "real_epoch": 3}, "real_epoch"),
            "sample only": ({"sample": 4, "target_organism": "E. coli"}, "Ambiguous count parameter 'sample'"),
        }
        for name, (params, text) in cases.items():
            with self.subTest(name):
                m = map_mac_amp({"parameters": params})
                self.assertFalse(m.runnable)
                joined = " ".join(m.blockers)
                self.assertIn(text, joined)
                self.assertEqual(joined.count("Conflicting values"), 1 if "Conflicting" in text else 0)

    def test_defaulted_counts_and_lengths_are_disclosed_in_notes(self):
        m = map_mac_amp({"parameters": {"target_organism": "E. coli"}})
        self.assertTrue(m.runnable, m.blockers)
        self.assertEqual(m.native_request["task"]["count"], 4)
        defaults = [n for n in m.notes if n.startswith("Defaulted:")]
        self.assertEqual(len(defaults), 2, m.notes)  # count and max_length
        m = map_mac_amp({"parameters": {"num_samples": 3, "max_length": 25, "target_organism": "E. coli"}})
        self.assertEqual([n for n in m.notes if n.startswith("Defaulted:")], [])
        only_sample = map_mac_amp({"parameters": {"sample": 4, "target_organism": "E. coli"}})
        self.assertEqual(len([b for b in only_sample.blockers]), 1, only_sample.blockers)

    def test_mapper_still_requires_reference_for_other_organisms(self):
        m = map_mac_amp({"parameters": {"num_samples": 4, "target_organism": "S. aureus"}})
        self.assertFalse(m.runnable)


if __name__ == "__main__":
    unittest.main()
