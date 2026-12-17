"""Translate a validated HU LAB request into a native-run request, or say why not.

Pure functions: no files, processes or network. The validated six-field request describes
*what the user asked for*; the research packages accept a narrower set of settings. Anything
that cannot be applied faithfully is reported as a blocker so the user can clarify it. It is
never dropped silently and never replaced by a guess.

Adding an algorithm: write one `map_<algorithm>` function here and register it in
`core.native_execution.build_algorithms`.
"""
from __future__ import annotations

import dataclasses
import hashlib
import json
import math
from dataclasses import dataclass, field
from typing import Any, Mapping

try:
    from hulab_native.macamp import MacAmpTask, normalize_target as _upstream_normalize_target
    from hulab_native.rl_diffusion import CONDITION_NAMES, RlPolicy, RlRequest
except ImportError:  # pragma: no cover
    CONDITION_NAMES = ("qed", "sas", "affinity")

    @dataclass(frozen=True)
    class RlPolicy:
        max_molecules: int = 32
        max_batch_size: int = 16
        affinity_range: tuple[float, float] = (-15.0, 5.0)

    @dataclass(frozen=True)
    class RlRequest:
        num_molecules: int
        batch_size: int
        conditions: dict[str, float]
        num_atoms: int | None = None
        seed: int | None = None

    @dataclass(frozen=True)
    class MacAmpTask:
        count: int
        max_length: int
        target: str

    def _upstream_normalize_target(raw: str) -> str:
        return " ".join(raw.strip().split())


_ECOLI_ALIASES = {
    "e. coli",
    "e.coli",
    "e coli",
    "ecoli",
    "e. coli.",
    "escherichia coli",
    "ec",
    "大肠杆菌",
}


def normalize_target(raw: str) -> str:
    cleaned = " ".join(str(raw or "").strip().split())
    if cleaned.lower() in _ECOLI_ALIASES:
        return "E. coli"
    normalized = _upstream_normalize_target(cleaned)
    if normalized.lower() in _ECOLI_ALIASES:
        return "E. coli"
    return normalized

_EXAMPLES = {
    "qed": "qed 0.9",
    "sas": "sas 2.5",
    "affinity": "affinity -6.7 kcal/mol",
}
_AFFINITY_UNITS = {"kcal/mol", "kcalmol-1", "kcal·mol-1", "kcal.mol-1"}
_MAC_COUNT_KEYS = ("num_samples", "sample")
_MAC_LENGTH_KEYS = ("max_length", "max_seq_len")
_MAC_FIXED_POLICY_KEYS = (
    "batch_size", "real_epoch", "sand_box_epoch", "real_train_stage_iteration", "sandbox_iteration",
    "reward_sample_num", "temperature", "ablation_mode", "experiment", "skip_independent_reviewer", "sample",
)
_ALLOWED_RL_CONDITIONS = tuple(CONDITION_NAMES)


@dataclass(frozen=True)
class NativeMapping:
    algorithm_id: str
    operation: str
    native_request: dict[str, Any] | None
    blockers: tuple[str, ...] = ()
    notes: tuple[str, ...] = ()
    limits: dict[str, Any] = field(default_factory=dict)

    @property
    def runnable(self) -> bool:
        return not self.blockers and self.native_request is not None

    def digest(self) -> str:
        """Identifies exactly what the user was shown; the run must echo it."""
        body = json.dumps(
            {
                "algorithm_id": self.algorithm_id,
                "operation": self.operation,
                "native_request": self.native_request,
            },
            sort_keys=True,
            allow_nan=False,
        )
        return hashlib.sha256(body.encode("utf-8")).hexdigest()


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _is_finite_number(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(float(value))
    )


def map_rl_diffusion(
    request: Mapping[str, Any],
    policy: RlPolicy = RlPolicy(),
) -> NativeMapping:
    """Map a validated HU LAB request to an RL-Diffusion native sampling request."""
    params = dict(request.get("parameters") or {})
    blockers: list[str] = []
    notes: list[str] = [
        "Conditioning values (qed, sas, affinity) are conditioning targets, not measured molecule properties.",
        "Validity reflects RDKit sanitization only; unusual heavy-atom structures are flagged for review.",
    ]
    limits = {
        "max_molecules": policy.max_molecules,
        "max_batch_size": policy.max_batch_size,
        "affinity_range": list(policy.affinity_range),
        "limits_are_placeholders": True,
    }

    count = params.get("n_samples")
    if count is None:
        count = min(8, int(policy.max_molecules))
        notes.append(f"Defaulted: no molecule count was given, so {count} will be generated.")
    elif not _is_int(count) or count < 1:
        blockers.append("The number of molecules must be a positive whole number.")
    elif count > policy.max_molecules:
        blockers.append(
            f"One RL-Diffusion run is currently limited to {policy.max_molecules} molecules "
            f"({count} were requested)."
        )

    batch_size = params.get("batch_size")
    if batch_size is None and _is_int(count) and count >= 1:
        batch_size = min(count, policy.max_batch_size)
    if batch_size is not None:
        if not _is_int(batch_size) or batch_size < 1:
            blockers.append("Batch size must be a positive whole number.")
        elif batch_size > policy.max_batch_size:
            blockers.append(
                f"Batch size {batch_size} exceeds the current limit of {policy.max_batch_size}."
            )

    num_atoms = params.get("num_atoms")
    if num_atoms is not None:
        if not _is_int(num_atoms) or not (1 <= num_atoms <= 26):
            blockers.append("num_atoms must be a whole number from 1 to 26.")

    seed = params.get("seed")
    if seed is not None and not _is_int(seed):
        blockers.append("seed must be a whole number when explicitly supplied.")

    conditions: dict[str, float] = {}
    raw_objectives = params.get("requested_objectives") or {}
    if not isinstance(raw_objectives, Mapping):
        blockers.append("requested_objectives must be an object.")
        raw_objectives = {}

    for raw_name, spec in raw_objectives.items():
        name = str(raw_name).strip().lower()
        if name not in _ALLOWED_RL_CONDITIONS:
            ex = _EXAMPLES.get(name, f"{name} <value>")
            blockers.append(
                f"Objective '{raw_name}' is not supported for RL-Diffusion; specify an exact target such as '{ex}'."
            )
            continue

        if isinstance(spec, Mapping):
            # The interpreter contract names this key "operator"; accept the legacy "op" too.
            # Never default a stated comparison to an exact target.
            if "operator" in spec and "op" in spec and str(spec["operator"]).strip().lower() != str(spec["op"]).strip().lower():
                blockers.append(f"Objective '{name}' has conflicting operator fields.")
                continue
            op = str(spec.get("operator", spec.get("op", "eq"))).strip().lower()
            val = spec.get("value")
            unit = str(spec.get("unit") or "").strip().lower()
            if op not in ("eq", "=", "exact", ""):
                blockers.append(
                    f"Objective '{name}' uses operator '{op}', which cannot be enforced as a range/threshold; "
                    f"provide an exact target value instead (e.g., '{_EXAMPLES.get(name, name)}')."
                )
                continue
        else:
            val = spec
            unit = ""

        if not _is_finite_number(val):
            blockers.append(f"Objective '{name}' requires a finite numeric value.")
            continue

        fval = float(val)
        if name == "qed" and not (0.0 <= fval <= 1.0):
            blockers.append("qed must be between 0.0 and 1.0.")
        elif name == "sas" and not (1.0 <= fval <= 10.0):
            blockers.append("sas must be between 1.0 and 10.0.")
        elif name == "affinity":
            if unit and unit not in _AFFINITY_UNITS:
                blockers.append(f"Unsupported affinity unit '{unit}'.")
            low, high = policy.affinity_range
            if not (low <= fval <= high):
                blockers.append(f"affinity {fval} is outside allowed range [{low}, {high}].")

        conditions[name] = fval

    unset = [c for c in _ALLOWED_RL_CONDITIONS if c not in conditions]
    if unset:
        notes.append(
            "Unset conditioning targets will be sampled from package histograms: " + ", ".join(unset)
        )

    if blockers:
        return NativeMapping(
            algorithm_id="rl_diffusion",
            operation="sample",
            native_request=None,
            blockers=tuple(blockers),
            notes=tuple(notes),
            limits=limits,
        )

    rl_req = RlRequest(
        num_molecules=int(count),
        batch_size=int(batch_size),
        conditions=conditions,
        num_atoms=int(num_atoms) if num_atoms is not None else None,
        seed=int(seed) if seed is not None else None,
    )
    payload = dataclasses.asdict(rl_req)
    return NativeMapping(
        algorithm_id="rl_diffusion",
        operation="sample",
        native_request=payload,
        blockers=(),
        notes=tuple(notes),
        limits=limits,
    )


def map_mac_amp(request: Mapping[str, Any]) -> NativeMapping:
    """Map a validated HU LAB request to a MAC-AMP native execution request."""
    params = dict(request.get("parameters") or {})
    blockers: list[str] = []
    notes: list[str] = [
        "MAC-AMP outputs are in-silico predictions, not experimental measurements.",
        "Submission uses canonical prompt verification and refuses preview/synthetic instances.",
    ]

    # The interpreter reports the peptide count as num_samples and the length as max_seq_len; they
    # mean the same thing as count / max_length. Conflicting spellings are refused, not guessed.
    def _pick(names: tuple[str, ...]) -> Any:
        found = {n: params[n] for n in names if params.get(n) is not None}
        if len({repr(v) for v in found.values()}) > 1:
            blockers.append("Conflicting values for " + " / ".join(found) + "; give one value.")
        return next(iter(found.values()), None)

    count = _pick(("count", "num_samples", "n_samples"))
    if count is None and "sample" in params:
        blockers.append("Ambiguous count parameter 'sample'; provide 'count' (1..1024).")
    for k in _MAC_FIXED_POLICY_KEYS:
        if k == "sample" and count is None:
            continue  # reported above as an ambiguous count
        if params.get(k) is not None:
            blockers.append(
                f"MAC-AMP setting '{k}' cannot be changed from chat; runs use MAC-AMP's fixed policy. Remove it from the request.")
    if count is None and "sample" not in params:
        count = 4
        notes.append("Defaulted: no peptide count was given, so 4 will be generated.")
    elif count is not None and (not _is_int(count) or not (1 <= count <= 1024)):
        blockers.append("Peptide 'count' must be a whole number from 1 to 1024.")

    max_length = _pick(("max_length", "max_seq_len"))
    length_given = max_length is not None
    if max_length is None:
        max_length = 40
    if not _is_int(max_length) or not (2 <= max_length <= 40):
        blockers.append("'max_length' must be a whole number from 2 to 40.")
    elif not length_given:
        notes.append("Defaulted: no maximum length was given, so 40 is used.")

    raw_target = request.get("target") or params.get("target") or params.get("target_organism")
    if not isinstance(raw_target, str) or not raw_target.strip():
        blockers.append("Specify a 'target' organism/label (e.g., 'E. coli').")
        normalized_target = ""
    else:
        normalized_target = normalize_target(raw_target.strip())

    reference_id = params.get("reference_id")
    reference_csv_path = params.get("reference_csv_path")
    if normalized_target == "E. coli":
        effective_ref_id = reference_id or "builtin"
    else:
        if not reference_id and not reference_csv_path:
            blockers.append(
                f"Target '{normalized_target}' is not built-in 'E. coli'; supply a reference CSV "
                "(SEQUENCE,Activity with MIC in uM, >=10 unique labeled rows)."
            )
        effective_ref_id = reference_id or "uploaded"
        notes.append(
            "Non-E. coli targets depend on user-supplied reference CSV data rather than a built-in set."
        )

    if blockers:
        return NativeMapping(
            algorithm_id="mac_amp",
            operation="peptide_generation",
            native_request=None,
            blockers=tuple(blockers),
            notes=tuple(notes),
        )

    task = MacAmpTask(
        count=int(count),
        max_length=int(max_length),
        target=normalized_target,
    )
    canonical_prompt = (
        f"Generate {task.count} AMP sequences with maximum length = {task.max_length} "
        f"against {task.target}"
    )
    return NativeMapping(
        algorithm_id="mac_amp",
        operation="peptide_generation",
        native_request={
            "task": {
                "count": task.count,
                "max_length": task.max_length,
                "target": task.target,
            },
            "canonical_prompt": canonical_prompt,
            "reference_id": effective_ref_id,
            "reference_csv_path": reference_csv_path,
        },
        blockers=(),
        notes=tuple(notes),
    )


def build_default_mappers() -> dict[str, Any]:
    """Registry of request mappers keyed by algorithm_id."""
    return {
        "rl_diffusion": map_rl_diffusion,
        "mac_amp": map_mac_amp,
    }
