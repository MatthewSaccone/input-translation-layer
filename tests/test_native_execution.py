"""Tests for real subprocess/service execution, mapping, GPU lock, and verification."""
from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from core.native_execution import (
    MIN_MAC_CHECKPOINT_BYTES,
    NativeConflict,
    NativeExecutionBridge,
    NativeSettings,
    NativeValidationError,
)
from core.native_mapping import map_mac_amp, map_rl_diffusion
from core.native_runtime import execute_native_request, preview_native_request


class NativeExecutionFeatureTests(unittest.TestCase):
    def _make_rl_package(self, base: Path) -> Path:
        pkg = base / "a_undergraduate"
        model_dir = pkg / "model"
        model_dir.mkdir(parents=True, exist_ok=True)
        (pkg / "generate.py").write_text("print('generate')\n", encoding="utf-8")
        (model_dir / "conditioning.npz").write_bytes(b"NPZ_DATA")
        ckpt = model_dir / "generative_model_ema_206.npy"
        ckpt.write_bytes(b"CKPT_WEIGHTS")
        (model_dir / "config.json").write_text(
            json.dumps({"experiment": {"checkpoint": "generative_model_ema_206.npy"}}),
            encoding="utf-8",
        )
        return pkg

    def _make_mac_package(self, base: Path, *, real_weights: bool = True) -> Path:
        pkg = base / "macamp-ready2use-main"
        ckpt = pkg / "checkpoints" / "pretrained" / "pytorch_model.bin"
        ckpt.parent.mkdir(parents=True, exist_ok=True)
        if real_weights:
            # Sparse/large file >= MIN_MAC_CHECKPOINT_BYTES
            with ckpt.open("wb") as f:
                f.seek(MIN_MAC_CHECKPOINT_BYTES)
                f.write(b"\x00")
        else:
            ckpt.write_bytes(b"version https://git-lfs.github.com/spec/v1\noid sha256:abc\n")
        return pkg

    def test_rl_subprocess_executes_and_verifies_outputs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pkg = self._make_rl_package(root)

            def fake_runner(cmd: list[str], cwd: Path, env: dict[str, str], timeout: float):
                self.assertIn("--device", cmd)
                self.assertEqual(cmd[cmd.index("--device") + 1], "cuda:0")
                out_dir = Path(cmd[cmd.index("--output-dir") + 1])
                self.assertFalse(out_dir.exists(), "generate.py must create --output-dir")
                out_dir.mkdir(parents=True, exist_ok=True)
                samples = {
                    "num_generated": 2,
                    "num_valid": 2,
                    "rdkit_validity_percent": 100.0,
                    "seed": 4242,
                    "device": "cuda:0",
                    "historical_rl_validity_percent": 99.22,
                    "validity_definition": "RDKit sanitization only",
                    "records": [
                        {"index": 0, "valid": True, "smiles": "CCO", "condition": {"qed": 0.9}},
                        {"index": 1, "valid": True, "smiles": "CC#N", "condition": {"qed": 0.9}},
                    ],
                }
                (out_dir / "samples.json").write_text(json.dumps(samples), encoding="utf-8")
                (out_dir / "samples.xyz").write_text("1\n\nC 0 0 0\n", encoding="utf-8")
                (out_dir / "molecules.smi").write_text("CCO\t0\nCC#N\t1\n", encoding="utf-8")
                (out_dir / "molecules.sdf").write_text("m0\n$$$$\nm1\n$$$$\n", encoding="utf-8")
                return 0, "ok", ""

            settings = NativeSettings(
                runs_dir=root / "runs",
                db_path=root / "native.sqlite3",
                rl_package_dir=pkg,
                rl_probe=lambda _pkg, _ckpt: {"cuda_available": True, "device": "cuda:0"},
                runner=fake_runner,
            )
            req = {
                "parameters": {
                    "n_samples": 2,
                    "batch_size": 2,
                    "seed": 4242,
                    "requested_objectives": {"qed": 0.9},
                }
            }
            with NativeExecutionBridge(settings) as bridge:
                with self.assertRaises(NativeValidationError):
                    execute_native_request(
                        bridge,
                        algorithm_id="rl_diffusion",
                        request_payload=req,
                        auto_confirm_digest=True,
                        native_flag=False,
                    )

                prev = preview_native_request(bridge, algorithm_id="rl_diffusion", request_payload=req)
                self.assertTrue(prev["runnable"])

                done = execute_native_request(
                    bridge,
                    algorithm_id="rl_diffusion",
                    request_payload=req,
                    confirmed_plan_digest=prev["plan_digest"],
                    native_flag=True,
                )
                self.assertEqual(done["state"], "COMPLETE_VERIFIED")
                self.assertEqual(len(done["result"]["molecules"]), 2)
                self.assertIn("unusual_structure_check_before_use", done["result"]["molecules"][1]["flags"])
                self.assertEqual(done["historical_reference"]["historical_rl_validity_percent"], 99.22)

    def test_mac_amp_service_executes_and_persists_result(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mac_pkg = self._make_mac_package(root, real_weights=True)
            calls: list[tuple[str, str]] = []

            def fake_http(method: str, url: str, body: dict | None, timeout: float) -> dict:
                calls.append((method, url))
                if url.endswith("/api/info"):
                    return {"preview": False, "model": "mac_amp_v1"}
                if url.endswith("/api/generate"):
                    return {"job_id": "job_42", "status": "completed"}
                if url.endswith("/api/jobs/job_42"):
                    return {
                        "status": "completed",
                        "result": {
                            "preview": False,
                            "prompt": body.get("prompt") if body else "Generate 2 AMP sequences with maximum length = 40 against E. coli",
                            "rows": ["KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQAATFAIRK", "GIGKFLHSAKKFGKAFVGEIMNS"],
                        },
                    }
                if url.endswith("/api/jobs/job_42/result"):
                    return {
                        "preview": False,
                        "prompt": "Generate 2 AMP sequences with maximum length = 40 against E. coli",
                        "rows": ["KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQAATFAIRK", "GIGKFLHSAKKFGKAFVGEIMNS"],
                    }
                return {}

            settings = NativeSettings(
                runs_dir=root / "runs",
                db_path=root / "native.sqlite3",
                mac_package_dir=mac_pkg,
                env={"MAC_AMP_DEVICE": "cuda"},
                http_json=fake_http,
                is_linux_or_wsl=lambda: True,
            )
            req = {"parameters": {"count": 2, "target": "E. coli"}}
            with NativeExecutionBridge(settings) as bridge:
                out = execute_native_request(
                    bridge,
                    algorithm_id="mac_amp",
                    request_payload=req,
                    auto_confirm_digest=True,
                    headers={"X-Review-Mode": "native"},
                )
                self.assertEqual(out["state"], "COMPLETE_VERIFIED")
                self.assertEqual(out["result"]["result_basis"], "in_silico_prediction")
                self.assertEqual(len(out["result"]["rows"]), 2)
                self.assertTrue(Path(out["result"]["artifact_path"]).exists())

    def test_mac_amp_blocks_lfs_pointer(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            mac_pkg = self._make_mac_package(root, real_weights=False)
            settings = NativeSettings(
                runs_dir=root / "runs",
                db_path=root / "native.sqlite3",
                mac_package_dir=mac_pkg,
                env={"MAC_AMP_DEVICE": "cuda"},
                is_linux_or_wsl=lambda: True,
            )
            with NativeExecutionBridge(settings) as bridge:
                with self.assertRaises(NativeValidationError):
                    execute_native_request(
                        bridge,
                        algorithm_id="mac_amp",
                        request_payload={"parameters": {"count": 4, "target": "E. coli"}},
                        auto_confirm_digest=True,
                        native_flag=True,
                    )




    def test_fastapi_native_endpoints_require_mode_and_execute_run(self) -> None:
        try:
            from fastapi.testclient import TestClient
        except ImportError:
            self.skipTest("fastapi TestClient not installed")

        from core.review_api import create_app

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            pkg = self._make_rl_package(root)

            def fake_runner(cmd: list[str], cwd: Path, env: dict[str, str], timeout: float):
                out_dir = Path(cmd[cmd.index("--output-dir") + 1])
                out_dir.mkdir(parents=True, exist_ok=True)
                samples = {
                    "num_generated": 1,
                    "num_valid": 1,
                    "rdkit_validity_percent": 100.0,
                    "seed": 7,
                    "device": "cuda:0",
                    "historical_rl_validity_percent": 99.22,
                    "validity_definition": "RDKit sanitization only",
                    "records": [
                        {"index": 0, "valid": True, "smiles": "CCO", "condition": {"qed": 0.85}},
                    ],
                }
                (out_dir / "samples.json").write_text(json.dumps(samples), encoding="utf-8")
                (out_dir / "samples.xyz").write_text("1\n\nC 0 0 0\n", encoding="utf-8")
                (out_dir / "molecules.smi").write_text("CCO\t0\n", encoding="utf-8")
                (out_dir / "molecules.sdf").write_text("m0\n$$$$\n", encoding="utf-8")
                return 0, "ok", ""

            settings = NativeSettings(
                runs_dir=root / "runs",
                db_path=root / "review.sqlite3",
                rl_package_dir=pkg,
                rl_probe=lambda _pkg, _ckpt: {"cuda_available": True, "device": "cuda:0"},
                runner=fake_runner,
            )
            with NativeExecutionBridge(settings) as bridge:
                app = create_app(
                    root / "review.sqlite3",
                    port=8765,
                    native_bridge=bridge,
                    native_enabled=True,
                )
                client = TestClient(app, base_url="http://127.0.0.1:8765")

                h = client.get("/health")
                self.assertEqual(h.status_code, 200)
                self.assertFalse(h.json()["execution_ready"])

                req = {"parameters": {"n_samples": 1, "seed": 7, "requested_objectives": {"qed": 0.85}}}
                prev_res = client.post(
                    "/native/preview",
                    headers={"X-Review-Mode": "native"},
                    json={"algorithm_id": "rl_diffusion", "request": req},
                )
                self.assertEqual(prev_res.status_code, 200)
                prev_data = prev_res.json()
                self.assertTrue(prev_data["runnable"])

                run_res = client.post(
                    "/native/run",
                    headers={"X-Review-Mode": "native"},
                    json={
                        "algorithm_id": "rl_diffusion",
                        "request": req,
                        "confirmed_plan_digest": prev_data["plan_digest"],
                    },
                )
                self.assertEqual(run_res.status_code, 200)
                run_data = run_res.json()
                self.assertEqual(run_data["state"], "COMPLETE_VERIFIED")
                self.assertEqual(len(run_data["result"]["molecules"]), 1)

                fetched = client.get(
                    f"/native/runs/{run_data['run_id']}",
                    headers={"X-Review-Mode": "native"},
                )
                self.assertEqual(fetched.status_code, 200)
                self.assertEqual(fetched.json()["state"], "COMPLETE_VERIFIED")


if __name__ == "__main__":
    unittest.main()
