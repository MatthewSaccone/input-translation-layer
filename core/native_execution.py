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

import dataclasses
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
import urllib.parse
import urllib.request
import uuid
from contextlib import contextmanager, nullcontext
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Iterator, Mapping, Protocol

from core.native_mapping import NativeMapping, build_default_mappers, normalize_target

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
    cluster_timeout_seconds: float = 4 * 3600.0
    cluster_poll_interval: float = 20.0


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


class ClusterRlDiffusionAdapter(RlDiffusionAdapter):
    """RL-Diffusion on the verified Compute Canada (Nibi) deployment.

    The mapped request is the same as for a local run. ``submit`` only sends the Slurm job and returns
    ``cc:<job>:<run id>``; ``poll`` reports the job's state and, once it has completed, downloads the four
    output files and checks them against the checksums computed on the node. ``collect`` then applies exactly
    the verification a local run gets (record count, CUDA device, required files).
    A cluster job cannot be re-attached after an app restart: its in-memory handle is gone, so it polls as lost.
    """

    execution = "compute_canada"
    POLL_FAILURE_LIMIT = 40
    UNKNOWN_LIMIT = 20

    def __init__(self, settings: NativeSettings, runs_root: Path, cluster: Any, *,
                 clock: Callable[[], float] = time.monotonic) -> None:
        # The local CUDA probe says nothing about the cluster, so it is not applied here.
        super().__init__(dataclasses.replace(settings, rl_probe=None), runs_root, runner=lambda *a, **k: (1, "", "not used"))
        self.cluster = cluster
        self.clock = clock

    def preflight(self) -> dict[str, Any]:
        local = super().preflight()
        if not local.get("ready"):
            return local
        ready = self.cluster.readiness()
        if not ready.get("ready"):
            return {"ready": False, "reason": ready.get("reason") or "Compute Canada is not ready."}
        return {**local, "device_policy": "cuda (10 GB H100 slice on Nibi)", "execution": "compute_canada", "allocation": ready.get("allocation")}

    def submit(self, run_id: str, mapped_request: Mapping[str, Any]) -> str:
        seed = mapped_request.get("seed")
        if seed is None:
            seed = self.settings.seed_factory() if self.settings.seed_factory else int(time.time()) % 1_000_000
        stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
        out_dir = self.runs_root / "rl_diffusion" / f"{stamp}_{run_id[:8]}"
        out_dir.parent.mkdir(parents=True, exist_ok=True)
        started_wall = _utc_now()
        t0 = self.clock()
        try:
            info = self.cluster.submit(run_id, mapped_request, int(seed))
        except Exception as exc:  # ClusterRunError carries a safe message
            raise NativeValidationError(str(exc)) from None
        ref = f"cc:{info['job']}:{run_id}"
        self._handles[ref] = {"run_id": run_id, "out_dir": out_dir, "job": info["job"], "job_dir": info["job_dir"],
                              "log_path": info["log_path"], "seed": seed, "status": "queued", "t0": t0,
                              "started_wall_clock": started_wall, "info": info, "poll_failures": 0, "unknown": 0,
                              "cmd": ["sbatch", info["job_dir"] + "/run.sh"]}
        return ref

    def _fail(self, rec: dict[str, Any], ref: str, code: str, message: str) -> dict[str, Any]:
        rec["status"] = "failed"
        return {"state": "failed", "output_dir": ref, "error_code": code, "error_message": message}

    def poll(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None:
            return {"state": "lost", "output_dir": handle_ref}
        if rec["status"] == "cancelled":
            return {"state": "cancelled", "output_dir": handle_ref}
        if rec["status"] == "failed":
            return {"state": "failed", "output_dir": handle_ref, "error_code": "CLUSTER_RUN_FAILED", "error_message": rec.get("message", "")}
        if rec["status"] == "completed":
            return {"state": "complete_candidate", "output_dir": handle_ref}
        job = rec["job"]
        try:
            state = self.cluster.state(job)
            rec["poll_failures"] = 0
        except Exception as exc:
            rec["poll_failures"] += 1
            if rec["poll_failures"] > self.POLL_FAILURE_LIMIT:
                rec["message"] = f"Lost contact with the cluster ({exc}). Slurm job {job} may still be running; see the Jobs tab."
                return self._fail(rec, handle_ref, "CLUSTER_UNREACHABLE", rec["message"])
            return {"state": "running", "output_dir": handle_ref}
        if state in {"PENDING", "RUNNING", "COMPLETING", "CONFIGURING", "REQUEUED", "RESIZING", "SUSPENDED", "STOPPED", "SIGNALING", "STAGE_OUT"}:
            rec["unknown"] = 0
            return {"state": "running", "output_dir": handle_ref}
        if state == "COMPLETED":
            try:
                manifest = self.cluster.fetch(rec["job_dir"], rec["run_id"], job, rec["out_dir"])
            except Exception as exc:
                rec["message"] = f"Slurm job {job} completed but its results could not be verified: {exc}"
                return self._fail(rec, handle_ref, "CLUSTER_RESULT_UNVERIFIED", rec["message"])
            rec["manifest"], rec["elapsed"], rec["status"] = manifest, round(self.clock() - rec["t0"], 3), "completed"
            return {"state": "complete_candidate", "output_dir": handle_ref}
        if state == "":
            rec["unknown"] += 1
            if rec["unknown"] > self.UNKNOWN_LIMIT:
                rec["message"] = f"The cluster no longer reports Slurm job {job}. Check the Jobs tab."
                return self._fail(rec, handle_ref, "CLUSTER_JOB_UNKNOWN", rec["message"])
            return {"state": "running", "output_dir": handle_ref}
        tail = " ".join((self.cluster.log_tail(rec["log_path"]) or "").split())[-500:]
        rec["message"] = f"The run on Slurm job {job} ended as {state}." + (f" Log tail: {tail}" if tail else "")
        return self._fail(rec, handle_ref, "CLUSTER_JOB_" + state, rec["message"])

    def cancel(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is not None:
            rec["status"] = "cancelled"
            try:
                self.cluster.cancel(rec["job"])
            except Exception:
                pass  # the job may already be gone; the Jobs tab can still cancel it
        return {"state": "cancelled", "output_dir": handle_ref}

    def collect(self, run_id: str, handle_ref: str, mapped_request: Mapping[str, Any]) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None or rec.get("status") != "completed" or "manifest" not in rec:
            raise NativeValidationError("The cluster results were not downloaded and verified.")
        out_dir = str(rec["out_dir"])
        manifest = rec["manifest"]
        gpu = str(manifest.get("gpu") or "")
        if not gpu:
            raise NativeValidationError("The cluster did not report which GPU ran the job.")
        self._handles[out_dir] = {"returncode": 0, "stderr": "", "cmd": rec["cmd"], "started_wall_clock": rec["started_wall_clock"],
                                  "elapsed_seconds": rec.get("elapsed")}
        try:
            collected = super().collect(run_id, out_dir, mapped_request)
        finally:
            self._handles.pop(out_dir, None)
        cluster_info = {"execution": "compute_canada", "slurm_job": rec["job"], "remote_job_dir": rec["job_dir"], "gpu": gpu,
                        "torch": manifest.get("torch"), "allocation": rec["info"].get("allocation"), "time_limit": rec["info"].get("time_limit"),
                        "elapsed_includes_queue": True}
        collected["presentable_result"].update(execution="compute_canada", cluster_job=rec["job"], gpu=gpu)
        collected["provenance_patch"]["cluster"] = cluster_info
        return collected


_AMINO_ACIDS = re.compile(r"[ACDEFGHIKLMNPQRSTVWY]+")
_SCORE_NAMES = ("activity", "amp", "safety", "structure")


def _finite_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and value == value and abs(value) != float("inf")


class MacAmpAdapter:
    """Runs MAC-AMP through its own authenticated local web service.

    ``submit`` parses the canonical prompt on the real service, checks that MAC-AMP understood it
    exactly as the app mapped it, starts the job and then waits for it to finish. The bridge holds
    the cross-algorithm GPU lock for that whole time. A scientific MAC-AMP run takes at least an
    hour, so ``settings.mac_timeout_seconds`` must be set well above that.
    """

    algorithm_id = "mac_amp"
    POLL_FAILURE_LIMIT = 10

    def __init__(self, settings: NativeSettings, *, poll_interval: float = 15.0,
                 sleep: Callable[[float], None] = time.sleep,
                 clock: Callable[[], float] = time.monotonic) -> None:
        from core.macamp_service import MacAmpClient, MacAmpCredentials
        self.settings = settings
        creds = settings.mac_config
        self.credentials = creds if isinstance(creds, MacAmpCredentials) else MacAmpCredentials.from_env(settings.env)
        self.client = MacAmpClient(self.credentials)
        self._poll_interval = poll_interval
        self._sleep = sleep
        self._clock = clock
        self._handles: dict[str, dict[str, Any]] = {}
        self._checkpoint_sha: str | None = None

    # -- helpers -------------------------------------------------------------------------------
    def _call(self, method: str, path: str, body: Mapping[str, Any] | None = None, timeout: float = 30.0) -> dict[str, Any]:
        from core.macamp_service import MacAmpServiceError
        try:
            return self.client.call(method, path, body, timeout)
        except MacAmpServiceError as exc:
            raise NativeValidationError(str(exc)) from None

    def _verify_checkpoint(self) -> dict[str, Any]:
        """Only when HULAB_MACAMP_DIR names the Windows copy of the install: check the real weights."""
        pkg = self.credentials.package_dir
        if pkg is None:
            return {}
        ckpt = pkg / "checkpoints" / "pretrained" / "pytorch_model.bin"
        if not ckpt.is_file():
            raise NativeValidationError(f"Missing {ckpt}.")
        size = ckpt.stat().st_size
        if size != MIN_MAC_CHECKPOINT_BYTES:
            raise NativeValidationError(
                f"MAC-AMP checkpoint is {size} bytes; expected {MIN_MAC_CHECKPOINT_BYTES} (a small file is an unpulled Git LFS pointer).")
        if self._checkpoint_sha is None:
            self._checkpoint_sha = _sha256_file(ckpt)
        return {"checkpoint": "pytorch_model.bin", "checkpoint_bytes": size, "checkpoint_sha256": self._checkpoint_sha}

    # -- adapter protocol ----------------------------------------------------------------------
    def preflight(self) -> dict[str, Any]:
        status = self.credentials.status()
        if not status["link_set"]:
            return {"ready": False, "reason": "The MAC-AMP link is not set. Start MAC-AMP and enter the link it prints."}
        if not status["key_set"]:
            return {"ready": False, "reason": "No OpenAI API key is set for MAC-AMP."}
        try:
            info = self._call("GET", "/api/info", None, 10.0)
            checkpoint = self._verify_checkpoint()
        except NativeValidationError as exc:
            return {"ready": False, "reason": self.credentials.scrub(str(exc))[:300]}
        if info.get("preview") is not False:
            return {"ready": False, "reason": "The MAC-AMP service is not confirmed to be a full (non-preview) server; refusing it."}
        readiness = info.get("readiness") if isinstance(info.get("readiness"), Mapping) else {}
        if readiness.get("ready") is not True:
            missing = readiness.get("missing")
            detail = ", ".join(str(m) for m in missing)[:200] if isinstance(missing, list) else "unknown"
            return {"ready": False, "reason": f"MAC-AMP reports it is not ready (missing: {detail})."}
        active = info.get("active_job")
        if active:
            try:
                if self._call("GET", f"/api/jobs/{urllib.parse.quote(str(active), safe='')}", None, 10.0).get("state") == "running":
                    return {"ready": False, "reason": "MAC-AMP already has a job running; wait for it or cancel it there."}
            except NativeValidationError:
                pass
        return {"ready": True, "gpu_probe": "passed (checked by MAC-AMP)", "service_model": info.get("model"),
                "score_policy": info.get("defaults") if isinstance(info.get("defaults"), Mapping) else None, **checkpoint}

    def submit(self, run_id: str, mapped_request: Mapping[str, Any]) -> str:
        task = dict(mapped_request.get("task") or {})
        prompt = str(mapped_request.get("canonical_prompt") or "")
        if mapped_request.get("reference_id") != "builtin" or mapped_request.get("reference_csv_path"):
            raise NativeValidationError("Only the built-in E. coli reference can be used from chat; uploaded references are not supported.")
        key = self.credentials.api_key()
        if not key:
            raise NativeValidationError("No OpenAI API key is set for MAC-AMP.")
        started = self._clock()

        parsed = self._call("POST", "/api/parse", {"prompt": prompt, "api_key": key}, 120.0)
        got = parsed.get("task") if isinstance(parsed.get("task"), Mapping) else {}
        same = (
            got.get("count") == task.get("count")
            and got.get("max_length") == task.get("max_length")
            and normalize_target(str(got.get("target") or "")).lower()
            == normalize_target(str(task.get("target") or "")).lower()
        )
        if not same or not isinstance(parsed.get("task_id"), str):
            raise NativeValidationError(
                f"MAC-AMP understood the request as {dict(got) or 'nothing'}, not {task}. Nothing was started.")
        job = self._call("POST", "/api/jobs", {"task_id": parsed["task_id"], "reference_id": "builtin", "api_key": key}, 120.0)
        job_id = job.get("job_id")
        if not isinstance(job_id, str) or not job_id:
            raise NativeValidationError("MAC-AMP did not return a job id.")
        quoted = urllib.parse.quote(job_id, safe="")
        rec = {"run_id": run_id, "job_id": job_id, "task": task, "prompt": prompt, "status": "running",
               "result": None, "elapsed": None, "message": None}
        self._handles[job_id] = rec

        deadline = started + float(self.settings.mac_timeout_seconds)
        failures = 0
        while True:
            try:
                status = self._call("GET", f"/api/jobs/{quoted}", None, 20.0)
                failures = 0
            except NativeValidationError as exc:
                failures += 1
                if failures >= self.POLL_FAILURE_LIMIT:
                    raise NativeValidationError(
                        f"Lost contact with MAC-AMP while its job {job_id} was running: {exc}") from None
                status = {}
            if status.get("preview") is True:
                raise NativeValidationError("MAC-AMP job reported preview=true; its output is not a real result.")
            state = str(status.get("state") or "").lower()
            if state in {"complete", "completed"}:
                rec["status"], rec["elapsed"] = "complete", round(self._clock() - started, 1)
                return job_id
            if state in {"failed", "cancelled"}:
                rec["status"] = state
                message = " ".join(str(status.get("message") or "").split())[:300]
                raise NativeValidationError(
                    f"MAC-AMP job {job_id} {state}" + (f": {message}" if message else "")
                    + (f" (code {status['error_code']})" if status.get("error_code") else "") + ".")
            if self._clock() >= deadline:
                try:
                    self._call("POST", f"/api/jobs/{quoted}/cancel", {}, 20.0)
                except NativeValidationError:
                    pass
                rec["status"] = "cancelled"
                raise NativeValidationError(
                    f"MAC-AMP did not finish within {self.settings.mac_timeout_seconds / 3600:g} hours; the job was cancelled.")
            self._sleep(self._poll_interval)

    def poll(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None:
            return {"state": "lost", "job_id": handle_ref}
        return {"state": rec["status"], "job_id": handle_ref}

    def cancel(self, handle_ref: str) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is not None:
            rec["status"] = "cancelled"
        try:
            self._call("POST", f"/api/jobs/{urllib.parse.quote(handle_ref, safe='')}/cancel", {}, 20.0)
        except NativeValidationError:
            pass
        return {"state": "cancelled", "job_id": handle_ref}

    def collect(self, run_id: str, handle_ref: str, mapped_request: Mapping[str, Any]) -> dict[str, Any]:
        rec = self._handles.get(handle_ref)
        if rec is None or rec.get("status") != "complete":
            raise NativeValidationError("MAC-AMP job state unavailable or lost after restart.")
        quoted = urllib.parse.quote(handle_ref, safe="")
        result = self._call("GET", f"/api/jobs/{quoted}/results", None, 60.0)
        task = dict(mapped_request.get("task") or {})

        artifact_dir = self.settings.runs_dir / "mac_amp" / run_id[:8]
        artifact_dir.mkdir(parents=True, exist_ok=True)
        artifact_path = artifact_dir / "result.json"
        artifact_path.write_text(json.dumps(result, indent=2), encoding="utf-8")  # raw copy kept even if checks fail

        if result.get("preview"):
            raise NativeValidationError("Refusing a MAC-AMP result marked preview.")
        raw_rows = result.get("rows")
        if not isinstance(raw_rows, list):
            raise NativeValidationError("MAC-AMP result has no sequence rows.")
        if len(raw_rows) != task.get("count"):
            raise NativeValidationError(
                f"MAC-AMP returned {len(raw_rows)} sequences but {task.get('count')} were requested. Raw output kept at {artifact_path}.")
        rows = []
        for i, row in enumerate(raw_rows):
            seq = row.get("sequence") if isinstance(row, Mapping) else None
            scores = row.get("scores") if isinstance(row, Mapping) else None
            if (not isinstance(seq, str) or not _AMINO_ACIDS.fullmatch(seq) or len(seq) > int(task.get("max_length") or 0)
                    or not isinstance(scores, Mapping) or not all(_finite_number(scores.get(n)) for n in _SCORE_NAMES)):
                raise NativeValidationError(f"MAC-AMP row {i} is malformed or exceeds the requested maximum length.")
            entry = {"index": i, "sequence": seq, "length": len(seq), "scores": {n: float(scores[n]) for n in _SCORE_NAMES}}
            if _finite_number(row.get("mic_um")):
                entry["mic_um"] = float(row["mic_um"])
            rows.append(entry)

        provenance: dict[str, Any] = {"elapsed_seconds": rec.get("elapsed"), "job_id": handle_ref, "mac_amp_prompt": rec["prompt"]}
        try:
            usage = self._call("GET", f"/api/jobs/{quoted}/usage", None, 30.0)
            provenance["api_usage"] = {k: usage.get(k) for k in ("input_tokens", "output_tokens", "cached_input_tokens") if _finite_number(usage.get(k))}
        except NativeValidationError:
            pass
        return {
            "presentable_result": {
                "algorithm_id": "mac_amp", "run_id": run_id, "result_basis": "in_silico_prediction",
                "target": task.get("target"), "requested_count": task.get("count"), "max_length": task.get("max_length"),
                "artifact_path": str(artifact_path), "job_id": handle_ref, "rows": rows,
            },
            "historical_reference": None,
            "provenance_patch": provenance,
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
        cluster_runner: Any = None,
    ) -> None:
        self.settings = settings
        self.cluster_runner = cluster_runner
        self.store = NativeRunStore(settings.db_path)
        self.adapters: dict[str, NativeAlgorithmAdapter] = dict(
            adapters if adapters is not None else build_algorithms(settings)
        )
        self.mappers: dict[str, Callable[[Mapping[str, Any]], NativeMapping]] = dict(
            mappers if mappers is not None else build_default_mappers()
        )
        # Only RL-Diffusion is deployable to the cluster. MAC-AMP stays local-only.
        self.cluster_adapters: dict[str, NativeAlgorithmAdapter] = (
            {"rl_diffusion": ClusterRlDiffusionAdapter(settings, settings.runs_dir, cluster_runner)} if cluster_runner is not None else {}
        )

    def close(self) -> None:
        self.store.close()

    def __enter__(self) -> "NativeExecutionBridge":
        return self

    def __exit__(self, exc_type: Any, exc_val: Any, exc_tb: Any) -> None:
        self.close()

    def _adapter_for(self, algorithm_id: str, execution: str) -> NativeAlgorithmAdapter | None:
        if execution == "compute_canada":
            return self.cluster_adapters.get(algorithm_id)
        return self.adapters.get(algorithm_id)

    @staticmethod
    def _execution_of(record: Mapping[str, Any]) -> str:
        return str((record.get("provenance") or {}).get("execution") or "local")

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
        execution: str = "local",
    ) -> dict[str, Any]:
        if execution not in ("local", "compute_canada"):
            raise NativeValidationError(f"Unknown execution target '{execution}'.")
        mapping = self.map_request(algorithm_id, request_payload)
        if not mapping.runnable or mapping.native_request is None:
            raise NativeValidationError("; ".join(mapping.blockers) or "Request is not runnable.")
        if mapping.digest() != confirmed_plan_digest:
            raise NativeConflict("Confirmed plan_digest does not match current mapped request.")

        adapter = self._adapter_for(algorithm_id, execution)
        if adapter is None:
            raise NativeValidationError(
                f"{algorithm_id} cannot run on Compute Canada." if execution == "compute_canada"
                else f"No native adapter registered for '{algorithm_id}'.")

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
            provenance={"preflight": preflight_info, "notes": list(mapping.notes), "execution": execution},
            conversation_id=conversation_id,
            turn_id=turn_id,
        )

        try:
            # The cluster has its own GPUs, so a remote run must not wait for (or hold) the local GPU lock.
            with (cross_algorithm_gpu_lock(self.settings.lock_path) if execution == "local" else nullcontext()):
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

    def _poll_once(self, run_id: str) -> tuple[dict[str, Any], str]:
        record = self.store.get_run(run_id)
        if record["state"] in {"COMPLETE_VERIFIED", "FAILED", "CANCELLED", "LOST"}:
            return record, record["state"].lower()
        adapter = self._adapter_for(record["algorithm_id"], self._execution_of(record))
        if adapter is None or not record["external_ref"]:
            return self.store.update_run(run_id, state="LOST"), "lost"
        status = adapter.poll(record["external_ref"])
        polled_state = str(status.get("state") or "running").lower()
        if polled_state == "cancelled":
            return self.store.update_run(run_id, state="CANCELLED"), polled_state
        if polled_state == "lost":
            return self.store.update_run(run_id, state="LOST"), polled_state
        if polled_state == "failed":
            return self.store.update_run(
                run_id,
                state="FAILED",
                error_code=str(status.get("error_code") or "NATIVE_FAILED"),
                error_message=str(status.get("error_message") or "Native execution failed."),
            ), polled_state
        return record, polled_state

    def poll_run(self, run_id: str) -> dict[str, Any]:
        return self._poll_once(run_id)[0]

    def wait_run(
        self,
        run_id: str,
        *,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
    ) -> dict[str, Any]:
        """Poll until the run is terminal or its output is ready to collect.

        Local adapters finish inside ``submit``, so they are polled exactly once. A cluster run is polled
        every ``cluster_poll_interval`` seconds, queue time included, until ``cluster_timeout_seconds``.
        """
        deadline = clock() + self.settings.cluster_timeout_seconds
        while True:
            record, polled = self._poll_once(run_id)
            if record["state"] in {"COMPLETE_VERIFIED", "FAILED", "CANCELLED", "LOST"} or polled != "running":
                return record
            if self._execution_of(record) != "compute_canada":
                return record
            if clock() >= deadline:
                self.cancel_run(run_id)
                return self.store.update_run(
                    run_id, state="FAILED", error_code="CLUSTER_TIMEOUT",
                    error_message="The run did not finish within the app's waiting limit and its Slurm job was cancelled.")
            sleep(self.settings.cluster_poll_interval)

    def cancel_run(self, run_id: str) -> dict[str, Any]:
        record = self.store.get_run(run_id)
        if record["state"] in {"COMPLETE_VERIFIED", "FAILED", "CANCELLED"}:
            return record
        adapter = self._adapter_for(record["algorithm_id"], self._execution_of(record))
        if adapter is not None and record["external_ref"]:
            adapter.cancel(record["external_ref"])
        return self.store.update_run(run_id, state="CANCELLED")

    def collect_run(self, run_id: str) -> dict[str, Any]:
        record = self.store.get_run(run_id)
        adapter = self._adapter_for(record["algorithm_id"], self._execution_of(record))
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
