"""Native scientific execution bridge for reviewed HU LAB requests.

Connects validated & mapped adapter inputs into real algorithm execution
entrypoints (RL-Diffusion subprocess via .venv_gpu/generate.py and MAC-AMP
service/CLI execution), enforces cross-algorithm GPU locking, verifies outputs,
persists native run records/links in dedicated SQLite tables, and keeps
mock/preview tables and `execution_ready: false` guarantees intact.

Adding a new algorithm:
  1. Implement an adapter adhering to `NativeAlgorithmAdapter`.
  2. Add `map_<algorithm>` in `core/native_mapping.py`.
  3. Register it in `build_algorithms(settings)`.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
import uuid
from contextlib import contextmanager
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator, Mapping, Protocol

from core.native_mapping import NativeMapping, build_default_mappers

MAX_GRID_BYTES = 6 * 1024 * 1024
MIN_MAC_CHECKPOINT_BYTES = 340_569_639
_UNUSUAL_SMILES_RE = re.compile(r"\[[^\]]*[+-][^\]]*\]|\[[A-Z][a-z]?\]|#")

_PUBLIC_ENV = (
    "device_name",
    "torch",
    "rdkit",
    "cuda",
    "checkpoint",
    "device",
    "service_model",
    "package_snapshot",
)


class NativeError(Exception):
    pass


class NativeNotFound(NativeError):
    pass


class NativeConflict(NativeError):
    pass


class NativeValidationError(NativeError):
    pass


class NativeAlgorithmAdapter(Protocol):
    algorithm_id: str

    def preflight(self) -> dict[str, Any]:
        ...

    def submit(self, run_id: str, mapped_request: Mapping[str, Any]) -> str:
        ...

    def poll(self, handle_ref: str) -> dict[str, Any]:
        ...

    def cancel(self, handle_ref: str) -> dict[str, Any]:
        ...

    def collect(
        self,
        run_id: str,
        handle_ref: str,
        mapped_request: Mapping[str, Any],
    ) -> dict[str, Any]:
        ...


RunnerFn = Callable[[list[str], Path, dict[str, str], float], tuple[int, str, str]]
HttpJsonFn = Callable[[str, str, dict[str, Any] | None, float], dict[str, Any]]


def _default_subprocess_runner(
    cmd: list[str],
    cwd: Path,
    env: dict[str, str],
    timeout_seconds: float,
) -> tuple[int, str, str]:
    proc = subprocess.run(
        cmd,
        cwd=str(cwd),
        env=env,
        capture_output=True,
        text=True,
        timeout=timeout_seconds,
    )
    return proc.returncode, proc.stdout, proc.stderr


def _default_http_json(
    method: str,
    url: str,
    body: dict[str, Any] | None,
    timeout_seconds: float,
) -> dict[str, Any]:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"} if body is not None else {}
    req = urllib.request.Request(url=url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
            raw = resp.read().decode("utf-8")
            return json.loads(raw) if raw.strip() else {}
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")
        raise NativeValidationError(f"HTTP {exc.code} from {url}: {detail}") from exc
    except urllib.error.URLError as exc:
        raise NativeValidationError(f"Failed reaching {url}: {exc.reason}") from exc


@dataclass(frozen=True)
class NativeSettings:
    runs_dir: Path
    db_path: Path
    rl_package_dir: Path | None = None
    mac_package_dir: Path | None = None
    mac_port: int = 8766
    mac_base_url: str | None = None
    lock_path: Path | None = None
    rl_timeout_seconds: float = 3600.0
    mac_timeout_seconds: float = 3600.0
    require_verified_snapshot: bool = True
    env: Mapping[str, str] | None = None
    rl_probe: Callable[[Path, Path], dict[str, Any]] | None = None
    mac_config: Any = None
    seed_factory: Callable[[], int | None] | None = None
    runner: RunnerFn | None = None
    http_json: HttpJsonFn | None = None
    is_linux_or_wsl: Callable[[], bool] | None = None


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def _default_is_linux_or_wsl() -> bool:
    if os.name == "posix":
        return True
    return bool(os.environ.get("WSL_DISTRO_NAME") or os.environ.get("WSL_INTEROP"))


@contextmanager
def cross_algorithm_gpu_lock(
    lock_path: Path | None,
    timeout_seconds: float = 30.0,
) -> Iterator[None]:
    """Exclusive lock across algorithms so RL-Diffusion and MAC-AMP share GPU safely."""
    if lock_path is None:
        yield
        return
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    deadline = time.monotonic() + timeout_seconds
    fd: int | None = None
    while True:
        try:
            fd = os.open(str(lock_path), os.O_CREAT | os.O_EXCL | os.O_RDWR)
            os.write(fd, f"pid={os.getpid()} ts={_utc_now()}\n".encode("utf-8"))
            break
        except FileExistsError:
            if time.monotonic() >= deadline:
                raise NativeConflict("GPU lock is held by another active native scientific run.")
            time.sleep(0.2)
    try:
        yield
    finally:
        if fd is not None:
            try:
                os.close(fd)
            finally:
                try:
                    lock_path.unlink(missing_ok=True)
                except OSError:
                    pass


class NativeRunStore:
    """SQLite persistence for native runs and conversation/turn links."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._lock = threading.Lock()
        self._ensure_schema()

    def close(self) -> None:
        with self._lock:
            if self._conn is not None:
                self._conn.close()
                self._conn = None  # type: ignore[assignment]

    def __enter__(self) -> "NativeRunStore":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        self.close()

    def _ensure_schema(self) -> None:
        with self._lock, self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS native_runs (
                    run_id TEXT PRIMARY KEY,
                    algorithm_id TEXT NOT NULL,
                    execution_kind TEXT NOT NULL CHECK (execution_kind = 'native_scientific'),
                    state TEXT NOT NULL,
                    plan_digest TEXT NOT NULL,
                    request_json TEXT NOT NULL,
                    mapped_request_json TEXT NOT NULL,
                    external_ref TEXT,
                    provenance_json TEXT NOT NULL,
                    result_json TEXT,
                    historical_ref_json TEXT,
                    error_code TEXT,
                    error_message TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS native_run_links (
                    link_id TEXT PRIMARY KEY,
                    run_id TEXT NOT NULL,
                    conversation_id TEXT,
                    turn_id TEXT,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(run_id) REFERENCES native_runs(run_id)
                )
                """
            )

    def create_run(
        self,
        *,
        run_id: str,
        algorithm_id: str,
        state: str,
        plan_digest: str,
        request_payload: Mapping[str, Any],
        mapped_request: Mapping[str, Any],
        provenance: Mapping[str, Any],
        conversation_id: str | None = None,
        turn_id: str | None = None,
    ) -> dict[str, Any]:
        now = _utc_now()
        with self._lock, self._conn:
            self._conn.execute(
                """
                INSERT INTO native_runs (
                    run_id, algorithm_id, execution_kind, state, plan_digest,
                    request_json, mapped_request_json, external_ref, provenance_json,
                    result_json, historical_ref_json, error_code, error_message,
                    created_at, updated_at
                ) VALUES (?, ?, 'native_scientific', ?, ?, ?, ?, NULL, ?, NULL, NULL, NULL, NULL, ?, ?)
                """,
                (
                    run_id,
                    algorithm_id,
                    state,
                    plan_digest,
                    json.dumps(dict(request_payload), sort_keys=True),
                    json.dumps(dict(mapped_request), sort_keys=True),
                    json.dumps(dict(provenance), sort_keys=True),
                    now,
                    now,
                ),
            )
            if conversation_id or turn_id:
                self._conn.execute(
                    """
                    INSERT INTO native_run_links (link_id, run_id, conversation_id, turn_id, created_at)
                    VALUES (?, ?, ?, ?, ?)
                    """,
                    (str(uuid.uuid4()), run_id, conversation_id, turn_id, now),
                )
        return self.get_run(run_id)

    def update_run(
        self,
        run_id: str,
        *,
        state: str | None = None,
        external_ref: str | None = None,
        provenance: Mapping[str, Any] | None = None,
        result_payload: Mapping[str, Any] | None = None,
        historical_ref: Mapping[str, Any] | None = None,
        error_code: str | None = None,
        error_message: str | None = None,
    ) -> dict[str, Any]:
        current = self.get_run(run_id)
        now = _utc_now()
        with self._lock, self._conn:
            self._conn.execute(
                """
                UPDATE native_runs
                SET state = ?, external_ref = ?, provenance_json = ?, result_json = ?,
                    historical_ref_json = ?, error_code = ?, error_message = ?, updated_at = ?
                WHERE run_id = ?
                """,
                (
                    state if state is not None else current["state"],
                    external_ref if external_ref is not None else current["external_ref"],
                    json.dumps(dict(provenance), sort_keys=True) if provenance is not None else json.dumps(current["provenance"], sort_keys=True),
                    json.dumps(dict(result_payload), sort_keys=True) if result_payload is not None else (json.dumps(current["result"], sort_keys=True) if current["result"] is not None else None),
                    json.dumps(dict(historical_ref), sort_keys=True) if historical_ref is not None else (json.dumps(current["historical_reference"], sort_keys=True) if current["historical_reference"] is not None else None),
                    error_code if error_code is not None else current["error_code"],
                    error_message if error_message is not None else current["error_message"],
                    now,
                    run_id,
                ),
            )
        return self.get_run(run_id)

    def get_run(self, run_id: str) -> dict[str, Any]:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM native_runs WHERE run_id = ?",
                (run_id,),
            ).fetchone()
        if row is None:
            raise NativeNotFound(f"Native run '{run_id}' not found.")
        return {
            "run_id": row["run_id"],
            "algorithm_id": row["algorithm_id"],
            "execution_kind": row["execution_kind"],
            "state": row["state"],
            "plan_digest": row["plan_digest"],
            "request": json.loads(row["request_json"]),
            "mapped_request": json.loads(row["mapped_request_json"]),
            "external_ref": row["external_ref"],
            "provenance": json.loads(row["provenance_json"]),
            "result": json.loads(row["result_json"]) if row["result_json"] else None,
            "historical_reference": (
                json.loads(row["historical_ref_json"]) if row["historical_ref_json"] else None
            ),
            "error_code": row["error_code"],
            "error_message": row["error_message"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def list_runs(self, limit: int = 50) -> list[dict[str, Any]]:
        bounded = max(1, min(int(limit), 200))
        with self._lock:
            rows = self._conn.execute(
                "SELECT run_id FROM native_runs ORDER BY created_at DESC LIMIT ?",
                (bounded,),
            ).fetchall()
        return [self.get_run(r["run_id"]) for r in rows]


def _resolve_rl_python(pkg_dir: Path) -> Path:
    candidates = [
        pkg_dir / ".venv_gpu" / "bin" / "python",
        pkg_dir / ".venv_gpu" / "Scripts" / "python.exe",
    ]
    for c in candidates:
        if c.exists():
            return c
    return Path(sys.executable)


class RlDiffusionAdapter:
    algorithm_id = "rl_diffusion"

    def __init__(
        self,
        settings: NativeSettings,
        runs_root: Path,
        runner: RunnerFn | None = None,
    ) -> None:
        self.settings = settings
        self.runs_root = runs_root
        self.runner = runner or settings.runner or _default_subprocess_runner
        self._handles: dict[str, dict[str, Any]] = {}

    def preflight(self) -> dict[str, Any]:
        pkg = self.settings.rl_package_dir
        if pkg is None or not pkg.exists():
            return {"ready": False, "reason": "RL-Diffusion package directory is not configured or missing."}
        gen_script = pkg / "generate.py"
        if not gen_script.exists():
            return {"ready": False, "reason": "Missing RL-Diffusion generate.py."}
        model_dir = pkg / "model"
        cfg_path = model_dir / "config.json"
        cond_path = model_dir / "conditioning.npz"
        if not cfg_path.exists() or not cond_path.exists():
            return {"ready": False, "reason": "Missing model/config.json or model/conditioning.npz."}
        cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
        ckpt_name = (cfg.get("experiment") or {}).get("checkpoint") or "generative_model_ema_206.npy"
        ckpt_path = model_dir / ckpt_name
        if not ckpt_path.exists():
            return {"ready": False, "reason": f"Checkpoint '{ckpt_name}' missing."}

        probe_info: dict[str, Any] = {}
        if self.settings.rl_probe is not None:
            probe_info = dict(self.settings.rl_probe(pkg, ckpt_path))
            if probe_info.get("cuda_available") is False:
                return {"ready": False, "reason": "CUDA is unavailable in RL-Diffusion runtime."}

        return {
            "ready": True,
            "device_policy": "cuda:0",
            "checkpoint": ckpt_name,
            "checkpoint_sha256": _sha256_file(ckpt_path),
            "config_sha256": _sha256_file(cfg_path),
            "generate_py_sha256": _sha256_file(gen_script),
            **{k: v for k, v in probe_info.items() if k in _PUBLIC_ENV},
        }

    def submit(self, run_id: str, mapped_request: Mapping[str, Any]) -> str:
        if self.settings.rl_package_dir is None:
            raise NativeValidationError("RL-Diffusion package directory is not configured.")
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        parent_dir = self.runs_root / "rl_diffusion"
        parent_dir.mkdir(parents=True, exist_ok=True)
        # Do NOT pre-create out_dir; generate.py creates it when writing outputs.
        out_dir = parent_dir / f"{stamp}_{run_id[:8]}"

        seed = mapped_request.get("seed")
        if seed is None:
            seed = self.settings.seed_factory() if self.settings.seed_factory else int(time.time()) % 1_000_000

        python_bin = _resolve_rl_python(self.settings.rl_package_dir)
        gen_script = self.settings.rl_package_dir / "generate.py"
        args = [
            "--num-molecules",
            str(mapped_request["num_molecules"]),
            "--batch-size",
            str(mapped_request["batch_size"]),
            "--seed",
            str(seed),
            "--device",
            "cuda:0",
            "--output-dir",
            str(out_dir),
            "--progress-json",
        ]
        if mapped_request.get("num_atoms") is not None:
            args.extend(["--num-atoms", str(mapped_request["num_atoms"])])
        for cond_name, cond_val in sorted((mapped_request.get("conditions") or {}).items()):
            args.extend([f"--{cond_name}", str(cond_val)])

        cmd = [str(python_bin), str(gen_script), *args]
        # Research subprocesses never need provider credentials, so do not pass them on.
        env = {k: v for k, v in os.environ.items()
               if not k.upper().endswith(("_API_KEY", "_TOKEN", "_SECRET", "_PASSWORD"))}
        if self.settings.env:
            env.update(self.settings.env)
        env["CUDA_VISIBLE_DEVICES"] = env.get("CUDA_VISIBLE_DEVICES", "0")

        started_wall = _utc_now()
        t0 = time.monotonic()
        rc, stdout, stderr = self.runner(
            cmd,
            self.settings.rl_package_dir,
            env,
            self.settings.rl_timeout_seconds,
        )
        elapsed = round(time.monotonic() - t0, 4)

        handle_ref = str(out_dir)
        self._handles[handle_ref] = {
            "run_id": run_id,
            "output_dir": str(out_dir),
            "cmd": cmd,
            "seed": seed,
            "returncode": rc,
            "stdout": stdout,
            "stderr": stderr,
            "started_wall_clock": started_wall,
            "elapsed_seconds": elapsed,
            "status": "completed" if rc == 0 else "failed",
        }
        return handle_ref

    def poll(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None:
            out_dir = Path(handle_ref)
            if (out_dir / "samples.json").exists() and (out_dir / "molecules.smi").exists():
                return {"state": "complete_candidate", "output_dir": str(out_dir)}
            return {"state": "lost", "output_dir": str(out_dir)}
        if rec.get("status") == "cancelled":
            return {"state": "cancelled", "output_dir": handle_ref}
        if rec.get("status") == "failed":
            return {
                "state": "failed",
                "output_dir": handle_ref,
                "error_code": "RL_SUBPROCESS_FAILED",
                "error_message": rec.get("stderr") or f"Exit code {rec.get('returncode')}",
            }
        if rec.get("status") == "completed":
            return {"state": "complete_candidate", "output_dir": handle_ref}
        return {"state": "running", "output_dir": handle_ref}

    def cancel(self, handle_ref: str) -> dict[str, Any]:
        if handle_ref in self._handles:
            self._handles[handle_ref]["status"] = "cancelled"
        return {"state": "cancelled", "output_dir": handle_ref}

    def collect(
        self,
        run_id: str,
        handle_ref: str,
        mapped_request: Mapping[str, Any],
    ) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is not None and rec.get("returncode") not in (None, 0):
            raise NativeValidationError(
                f"RL-Diffusion exited with code {rec.get('returncode')}: {rec.get('stderr') or ''}"
            )

        out_dir = Path(handle_ref)
        required = ("samples.json", "samples.xyz", "molecules.smi", "molecules.sdf")
        missing = [name for name in required if not (out_dir / name).exists()]
        if missing:
            raise NativeValidationError(
                f"Incomplete RL-Diffusion run output; missing artifacts: {', '.join(missing)}"
            )

        data = json.loads((out_dir / "samples.json").read_text(encoding="utf-8"))
        expected_count = int(mapped_request["num_molecules"])
        records = data.get("records")
        if (
            data.get("num_generated") != expected_count
            or not isinstance(records, list)
            or len(records) != expected_count
        ):
            raise NativeValidationError("RL-Diffusion output count does not match requested count.")

        device = str(data.get("device") or "")
        if not device.startswith("cuda"):
            raise NativeValidationError(f"RL-Diffusion run must use CUDA device; found '{device}'.")

        historical_ref = {
            "historical_rl_validity_percent": data.get("historical_rl_validity_percent"),
            "source": "rl_diffusion_samples_json",
            "note": "Historical reference only; not a metric of this run.",
        }

        molecules: list[dict[str, Any]] = []
        for idx, rec_item in enumerate(records):
            if rec_item.get("index") != idx:
                raise NativeValidationError(f"Invalid or duplicate record index at position {idx}.")
            smiles = str(rec_item.get("smiles") or "")
            flags = ["unusual_structure_check_before_use"] if _UNUSUAL_SMILES_RE.search(smiles) else []
            molecules.append(
                {
                    "index": idx,
                    "valid": bool(rec_item.get("valid")),
                    "smiles": smiles,
                    "conditioning_targets": dict(rec_item.get("condition") or {}),
                    "flags": flags,
                    "result_basis": "in_silico_diffusion_output",
                }
            )

        return {
            "presentable_result": {
                "algorithm_id": "rl_diffusion",
                "run_id": run_id,
                "output_dir": str(out_dir),
                "validity_definition": data.get("validity_definition") or "RDKit sanitization only",
                "rdkit_validity_percent": data.get("rdkit_validity_percent"),
                "num_generated": data.get("num_generated"),
                "num_valid": data.get("num_valid"),
                "device": device,
                "seed": data.get("seed"),
                "diffusion_steps": data.get("diffusion_steps"),
                "checkpoint": data.get("checkpoint"),
                "condition_overrides": dict(data.get("condition_overrides") or {}),
                "molecules": molecules,
            },
            "historical_reference": historical_ref,
            "provenance_patch": {
                "started_wall_clock": rec.get("started_wall_clock") if rec else None,
                "elapsed_seconds": rec.get("elapsed_seconds") if rec else None,
                "cmd": rec.get("cmd") if rec else None,
            },
        }


class MacAmpAdapter:
    algorithm_id = "mac_amp"

    def __init__(
        self,
        settings: NativeSettings,
        http_json: HttpJsonFn | None = None,
    ) -> None:
        self.settings = settings
        self.http_json = http_json or settings.http_json or _default_http_json
        self._is_linux_or_wsl = settings.is_linux_or_wsl or _default_is_linux_or_wsl
        self._handles: dict[str, dict[str, Any]] = {}

    def _base_url(self) -> str:
        if self.settings.mac_base_url:
            return self.settings.mac_base_url.rstrip("/")
        return f"http://127.0.0.1:{self.settings.mac_port}"

    def preflight(self) -> dict[str, Any]:
        if not self._is_linux_or_wsl():
            return {"ready": False, "reason": "MAC-AMP requires Linux or WSL execution."}
        pkg = self.settings.mac_package_dir
        if pkg is None or not pkg.exists():
            return {"ready": False, "reason": "MAC-AMP package directory is not configured or missing."}
        ckpt = pkg / "checkpoints" / "pretrained" / "pytorch_model.bin"
        if not ckpt.exists():
            return {"ready": False, "reason": "Missing checkpoints/pretrained/pytorch_model.bin."}
        size = ckpt.stat().st_size
        if size < MIN_MAC_CHECKPOINT_BYTES:
            return {
                "ready": False,
                "reason": (
                    f"MAC-AMP checkpoint file is {size} bytes (< {MIN_MAC_CHECKPOINT_BYTES} bytes); "
                    "likely an unpulled Git LFS pointer."
                ),
            }

        merged_env = dict(os.environ)
        if self.settings.env:
            merged_env.update(self.settings.env)
        mac_device = str(merged_env.get("MAC_AMP_DEVICE") or "").strip().lower()
        if mac_device != "cuda":
            return {
                "ready": False,
                "reason": f"MAC_AMP_DEVICE must be 'cuda'; found '{mac_device or 'unset'}'.",
            }

        info = self.http_json("GET", f"{self._base_url()}/api/info", None, 10.0)
        if info.get("preview") is True:
            return {
                "ready": False,
                "reason": "MAC-AMP service reported preview=true; refusing preview/synthetic server.",
            }

        return {
            "ready": True,
            "checkpoint": "pytorch_model.bin",
            "checkpoint_bytes": size,
            "checkpoint_sha256": _sha256_file(ckpt),
            "device": "cuda",
            "service_model": info.get("model") or info.get("service_model") or "mac_amp",
        }

    def submit(self, run_id: str, mapped_request: Mapping[str, Any]) -> str:
        task = dict(mapped_request.get("task") or {})
        canonical_prompt = str(mapped_request.get("canonical_prompt") or "")
        payload = {
            "count": task.get("count"),
            "max_length": task.get("max_length"),
            "target": task.get("target"),
            "prompt": canonical_prompt,
            "reference_id": mapped_request.get("reference_id"),
        }
        resp = self.http_json("POST", f"{self._base_url()}/api/generate", payload, 30.0)
        if resp.get("preview") is True:
            raise NativeValidationError("MAC-AMP /api/generate returned preview=true.")
        job_id = str(resp.get("job_id") or f"macamp:{run_id[:12]}")
        self._handles[job_id] = {
            "run_id": run_id,
            "job_id": job_id,
            "task": task,
            "canonical_prompt": canonical_prompt,
            "status": str(resp.get("status") or "running"),
            "persisted_result": None,
        }
        return job_id

    def poll(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None:
            return {"state": "lost", "job_id": handle_ref}
        if rec.get("status") == "cancelled":
            return {"state": "cancelled", "job_id": handle_ref}
        try:
            resp = self.http_json(
                "GET",
                f"{self._base_url()}/api/jobs/{handle_ref}",
                None,
                15.0,
            )
        except NativeValidationError:
            return {"state": "lost", "job_id": handle_ref}

        if resp.get("preview") is True:
            return {
                "state": "failed",
                "job_id": handle_ref,
                "error_code": "PREVIEW_REJECTED",
                "error_message": "MAC-AMP job reported preview=true.",
            }
        # Immediately persist completed result payload in case volatile server memory evicts it.
        if "result" in resp and resp["result"] is not None:
            rec["persisted_result"] = resp["result"]
        st = str(resp.get("status") or rec.get("status") or "running").lower()
        rec["status"] = st
        return {"state": st, "job_id": handle_ref}

    def cancel(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is not None:
            rec["status"] = "cancelled"
        try:
            self.http_json(
                "POST",
                f"{self._base_url()}/api/jobs/{handle_ref}/cancel",
                {},
                15.0,
            )
        except NativeValidationError:
            pass
        return {"state": "cancelled", "job_id": handle_ref}

    def collect(
        self,
        run_id: str,
        handle_ref: str,
        mapped_request: Mapping[str, Any],
    ) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None:
            raise NativeValidationError("MAC-AMP job state unavailable or lost after restart.")

        result_obj = rec.get("persisted_result")
        if result_obj is None:
            resp = self.http_json(
                "GET",
                f"{self._base_url()}/api/jobs/{handle_ref}/result",
                None,
                30.0,
            )
            if resp.get("preview") is True:
                raise NativeValidationError("Refusing preview/synthetic MAC-AMP result.")
            result_obj = resp.get("result") if isinstance(resp.get("result"), Mapping) else resp
            rec["persisted_result"] = result_obj

        if not isinstance(result_obj, Mapping) or result_obj.get("preview") is True:
            raise NativeValidationError("MAC-AMP result is missing or marked preview=true.")

        expected_prompt = str(mapped_request.get("canonical_prompt") or "")
        returned_prompt = str(result_obj.get("prompt") or expected_prompt)
        if expected_prompt and returned_prompt != expected_prompt:
            raise NativeValidationError(
                f"MAC-AMP canonical prompt mismatch: expected '{expected_prompt}', got '{returned_prompt}'."
            )

        rows = list(result_obj.get("rows") or result_obj.get("sequences") or [])
        expected_count = int((mapped_request.get("task") or {}).get("count", 0))
        if len(rows) != expected_count:
            raise NativeValidationError(
                f"MAC-AMP result count {len(rows)} does not match requested count {expected_count}."
            )

        # Persist artifact snapshot on disk under runs_dir/mac_amp
        artifact_dir = self.settings.runs_dir / "mac_amp" / run_id[:8]
        artifact_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = artifact_dir / "result.json"
        artifact_path.write_text(json.dumps(dict(result_obj), indent=2), encoding="utf-8")

        return {
            "presentable_result": {
                "algorithm_id": "mac_amp",
                "run_id": run_id,
                "result_basis": "in_silico_prediction",
                "target": (mapped_request.get("task") or {}).get("target"),
                "artifact_path": str(artifact_path),
                "rows": rows,
            },
            "historical_reference": None,
        }


def build_algorithms(settings: NativeSettings) -> dict[str, NativeAlgorithmAdapter]:
    """Single registry of native algorithm adapters. Add future algorithms here."""
    runs_root = settings.runs_dir
    return {
        "rl_diffusion": RlDiffusionAdapter(settings, runs_root),
        "mac_amp": MacAmpAdapter(settings),
    }


class NativeExecutionBridge:
    """Orchestrates mapping -> confirmation digest -> preflight -> GPU lock -> adapter -> store."""

    def __init__(
        self,
        settings: NativeSettings,
        adapters: Mapping[str, NativeAlgorithmAdapter] | None = None,
        mappers: Mapping[str, Callable[[Mapping[str, Any]], NativeMapping]] | None = None,
    ) -> None:
        self.settings = settings
        self.store = NativeRunStore(settings.db_path)
        self.adapters: dict[str, NativeAlgorithmAdapter] = dict(
            adapters if adapters is not None else build_algorithms(settings)
        )
        self.mappers: dict[str, Callable[[Mapping[str, Any]], NativeMapping]] = dict(
            mappers if mappers is not None else build_default_mappers()
        )

    def close(self) -> None:
        self.store.close()

    def __enter__(self) -> "NativeExecutionBridge":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        self.close()

    def map_request(
        self,
        algorithm_id: str,
        request_payload: Mapping[str, Any],
    ) -> NativeMapping:
        mapper = self.mappers.get(algorithm_id)
        if mapper is None:
            return NativeMapping(
                algorithm_id=algorithm_id,
                operation="unknown",
                native_request=None,
                blockers=(f"No native mapping registered for algorithm '{algorithm_id}'.",),
            )
        return mapper(request_payload)

    def start_run(
        self,
        *,
        algorithm_id: str,
        request_payload: Mapping[str, Any],
        confirmed_plan_digest: str,
        conversation_id: str | None = None,
        turn_id: str | None = None,
        run_id: str | None = None,
    ) -> dict[str, Any]:
        mapping = self.map_request(algorithm_id, request_payload)
        if not mapping.runnable or mapping.native_request is None:
            raise NativeValidationError("; ".join(mapping.blockers) or "Request is not runnable.")
        if mapping.digest() != confirmed_plan_digest:
            raise NativeConflict("Confirmed plan_digest does not match current mapped request.")

        adapter = self.adapters.get(algorithm_id)
        if adapter is None:
            raise NativeValidationError(f"No native adapter registered for '{algorithm_id}'.")

        preflight_info = adapter.preflight()
        if not preflight_info.get("ready"):
            raise NativeValidationError(
                preflight_info.get("reason") or f"Preflight failed for '{algorithm_id}'."
            )

        run_id = run_id or str(uuid.uuid4())
        self.store.create_run(
            run_id=run_id,
            algorithm_id=algorithm_id,
            state="READY_CHECKED",
            plan_digest=confirmed_plan_digest,
            request_payload=request_payload,
            mapped_request=mapping.native_request,
            provenance={"preflight": preflight_info, "notes": list(mapping.notes)},
            conversation_id=conversation_id,
            turn_id=turn_id,
        )

        try:
            with cross_algorithm_gpu_lock(self.settings.lock_path):
                handle_ref = adapter.submit(run_id, mapping.native_request)
                return self.store.update_run(
                    run_id,
                    state="RUNNING",
                    external_ref=handle_ref,
                )
        except Exception as exc:
            # Never leave a created run stranded in READY_CHECKED (timeout, lock failure, crash).
            self.store.update_run(
                run_id,
                state="FAILED",
                error_code="NATIVE_SUBMIT_FAILED",
                error_message=f"{type(exc).__name__}: {exc}"[:500],
            )
            raise

    def poll_run(self, run_id: str) -> dict[str, Any]:
        record = self.store.get_run(run_id)
        if record["state"] in {"COMPLETE_VERIFIED", "FAILED", "CANCELLED", "LOST"}:
            return record
        adapter = self.adapters.get(record["algorithm_id"])
        if adapter is None or not record["external_ref"]:
            return self.store.update_run(run_id, state="LOST")
        status = adapter.poll(record["external_ref"])
        polled_state = str(status.get("state") or "running").lower()
        if polled_state == "cancelled":
            return self.store.update_run(run_id, state="CANCELLED")
        if polled_state == "lost":
            return self.store.update_run(run_id, state="LOST")
        if polled_state == "failed":
            return self.store.update_run(
                run_id,
                state="FAILED",
                error_code=str(status.get("error_code") or "NATIVE_FAILED"),
                error_message=str(status.get("error_message") or "Native execution failed."),
            )
        return record

    def cancel_run(self, run_id: str) -> dict[str, Any]:
        record = self.store.get_run(run_id)
        if record["state"] in {"COMPLETE_VERIFIED", "FAILED", "CANCELLED"}:
            return record
        adapter = self.adapters.get(record["algorithm_id"])
        if adapter is not None and record["external_ref"]:
            adapter.cancel(record["external_ref"])
        return self.store.update_run(run_id, state="CANCELLED")

    def collect_run(self, run_id: str) -> dict[str, Any]:
        record = self.store.get_run(run_id)
        adapter = self.adapters.get(record["algorithm_id"])
        if adapter is None or not record["external_ref"]:
            raise NativeValidationError("Run has no active adapter or execution reference.")
        try:
            collected = adapter.collect(
                run_id,
                record["external_ref"],
                record["mapped_request"],
            )
        except NativeValidationError as exc:
            return self.store.update_run(
                run_id,
                state="FAILED",
                error_code="RESULT_VERIFICATION_FAILED",
                error_message=str(exc),
            )

        prov = dict(record.get("provenance") or {})
        if collected.get("provenance_patch"):
            prov.update(collected["provenance_patch"])

        return self.store.update_run(
            run_id,
            state="COMPLETE_VERIFIED",
            provenance=prov,
            result_payload=collected["presentable_result"],
            historical_ref=collected.get("historical_reference"),
        )
