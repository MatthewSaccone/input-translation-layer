"""Research chat runtime for the authenticated owner workbench.

One chat turn = interpret (LLM) -> validate -> map -> start a native run on a background worker
-> verify the output -> write a Markdown reply that carries the run's provenance.

Nothing here simulates a result. A reply claims a run only when ``NativeExecutionBridge`` reports
COMPLETE_VERIFIED for it; every other outcome is written as a clearly labelled failure.
"""
from __future__ import annotations

import copy
import os
from pathlib import Path
import re
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Mapping

import owner_chat_store as store
from core.native_execution import NativeError, NativeExecutionBridge, NativeNotFound
from core.validator import validate_translation_request
from llm.interpreter import interpret_user_prompt
from llm.prompts import DEFAULT_ALGORITHM_SPECS

MAX_TEXT = 4000
MAX_SDF_BYTES = 8 * 1024 * 1024
RUN_ID_RE = re.compile(r"^[0-9a-fA-F-]{8,64}$")
# Only agents whose algorithm has a verified native adapter may run. Chat never trusts a
# client-supplied algorithm: the agent is read from the saved draft.
AGENT_ALGORITHMS = {"rl-diffusion-sampling": "rl_diffusion", "resource-rl-diffusion-sampling": "rl_diffusion",
                    "mac-amp-peptides": "mac_amp", "resource-mac-amp-peptides": "mac_amp"}
ALGORITHM_LABELS = {"rl_diffusion": "RL-Diffusion", "mac_amp": "MAC-AMP"}
# The bridge validates paths itself; this is an opaque, application-supplied reference.
MODEL_REFS = {"rl_diffusion": "local-package:rl_diffusion", "mac_amp": "local-service:mac_amp"}
SAMPLE_DESCRIPTIONS = {
    "rl_diffusion": "Sample new 3D small molecules with the supplied RL-Diffusion inference model "
                    "(exact qed / sas / affinity conditioning targets only).",
    "mac_amp": "Design antimicrobial peptide candidates with MAC-AMP for a named target bacterium. "
               "Only the number of peptides, the maximum length and the target organism can be set; "
               "every other MAC-AMP setting is fixed.",
}
TERMINAL_RUN_STATES = {"COMPLETE_VERIFIED", "FAILED", "CANCELLED", "LOST"}
EXECUTIONS = ("local", "compute_canada")
CLUSTER_ALGORITHMS = {"rl_diffusion"}


class Busy(Exception):
    """Another research request or run is in progress."""


class ProviderUnavailable(Exception):
    """The language model could not interpret the request; no turn was recorded."""


def _t(lang: str, en: str, zh: str) -> str:
    return zh if lang == "zh" else en


def _cell(value: Any) -> str:
    return str(value if value is not None else "").replace("|", "¦").replace("\n", " ")


def _short(value: Any, n: int = 12) -> str:
    return str(value or "")[:n]


def _fmt(value: Any, digits: int = 3) -> str:
    return f"{value:.{digits}f}" if isinstance(value, (int, float)) and not isinstance(value, bool) else "—"


# ---------------------------------------------------------------------------------------------
# Reply formatting (Markdown rendered by the existing chat component)
# ---------------------------------------------------------------------------------------------
def needs_input_reply(lang: str, issues: list[str]) -> str:
    lines = [_t(lang, "**No run was started.** I need the following before this can run:",
                "**尚未开始运行。** 运行前还需要：")]
    lines += [f"- {i}" for i in issues]
    lines.append(_t(lang, "Nothing was executed and no results were produced.", "未执行任何计算，也没有产生结果。"))
    return "\n".join(lines)


def plan_reply(lang: str, algorithm: str, mapping: Any, digest: str, execution: str = "local",
               allocation: str = "", awaiting: bool = False) -> str:
    if algorithm == "mac_amp":
        return mac_plan_reply(lang, mapping, digest)
    label = ALGORITHM_LABELS.get(algorithm, algorithm)
    remote = execution == "compute_canada"
    req = mapping.native_request or {}
    targets = req.get("conditions") or {}
    rows = [
        (_t(lang, "Molecules", "分子数"), req.get("num_molecules")),
        (_t(lang, "Batch size", "批大小"), req.get("batch_size")),
        (_t(lang, "Conditioning targets", "条件目标"),
         ", ".join(f"{k} = {v:g}" for k, v in sorted(targets.items())) or _t(lang, "package defaults (sampled)", "使用包默认分布")),
        (_t(lang, "Seed", "随机种子"), req.get("seed") if req.get("seed") is not None else _t(lang, "assigned at run time and recorded", "运行时指定并记录")),
        (_t(lang, "Device policy", "设备策略"), _t(lang, "a 10 GB H100 slice on Nibi (no CPU fallback); the GPU name is read back from the node",
                                                 "Nibi 上 10 GB 的 H100 切片（无 CPU 回退）；GPU 名称由计算节点回传") if remote else "cuda:0 (no CPU fallback)"),
        *([(_t(lang, "Where", "运行位置"), _t(lang, "Compute Canada (Nibi). The first request of a session waits in the cluster queue; later ones use the same GPU job.",
                                          "Compute Canada（Nibi）。每个会话的首个请求需在集群队列中等待；之后的请求复用同一 GPU 作业。")),
           (_t(lang, "Allocation", "分配账户"), allocation or "—")] if remote else []),
        (_t(lang, "Plan digest", "计划摘要"), _short(digest)),
    ]
    if awaiting:
        head = _t(lang, f"**Plan for {label} on Compute Canada (Nibi) — waiting for your confirmation.** Nothing has been submitted yet.",
                  f"**{label} 在 Compute Canada（Nibi）上的运行计划 — 等待您确认。** 尚未提交任何作业。")
    else:
        head = _t(lang, f"**Running {label} {'on Compute Canada (Nibi)' if remote else 'locally'}.** This request was mapped to the plan below; the run must match it exactly.",
                  f"**正在{'Compute Canada（Nibi）上' if remote else '本地'}运行 {label}。** 请求已映射为下列计划，运行必须与之完全一致。")
    out = [head,
           "", "| " + _t(lang, "Setting", "设置") + " | " + _t(lang, "Value", "值") + " |", "|---|---|"]
    out += [f"| {_cell(k)} | {_cell(v)} |" for k, v in rows]
    out += ["", _t(lang, "Results appear here only after the output files have been verified.",
                   "只有在输出文件通过验证后，结果才会显示在这里。")]
    for note in mapping.notes:
        out.append(f"- {note}")
    if awaiting:
        out += ["", _t(lang, f"Press **Submit to Compute Canada** to send this plan. It uses allocation time on `{allocation or 'your saved allocation'}`: the GPU session stays reserved until 30 minutes pass with no request (3 hours at most). "
                            "Press **Cancel** to discard it; nothing is submitted until you confirm.",
                       f"点击 **提交到 Compute Canada** 发送此计划，将消耗 `{allocation or '已保存的分配账户'}` 的分配时间：GPU 会话会保留到连续 30 分钟无请求为止（最长 3 小时）。点击 **取消** 放弃；确认之前不会提交任何作业。")]
    return "\n".join(out)


def cluster_unavailable_reply(lang: str, reason: str) -> str:
    return "\n".join([_t(lang, "**No run was started.** This chat is set to run on Compute Canada (Nibi), which is not ready:",
                          "**尚未开始运行。** 此对话设为在 Compute Canada（Nibi）上运行，但它尚未就绪："),
                       f"- {reason}",
                       _t(lang, "The request was not interpreted, nothing was submitted, and nothing fell back to your computer. "
                                "Open Settings → Compute Canada to connect, choose an allocation, or deploy RL-Diffusion.",
                          "请求未被解析，未提交任何作业，也没有回退到本机运行。请打开「设置 → Compute Canada」进行连接、选择分配账户或部署 RL-Diffusion。")])


def _defaults_lines(lang: str, prov: Mapping[str, Any]) -> list[str]:
    notes = [n for n in (prov.get("notes") or []) if isinstance(n, str) and n.startswith("Defaulted:")]
    if not notes:
        return []
    return ["", _t(lang, "**Defaults applied** (not stated in your request)", "**已应用默认值**（请求中未说明）")] + [f"- {n}" for n in notes]


def result_reply(lang: str, record: Mapping[str, Any]) -> str:
    if record.get("algorithm_id") == "mac_amp":
        return mac_result_reply(lang, record)
    result = record.get("result") or {}
    prov = record.get("provenance") or {}
    pre = prov.get("preflight") or {}
    label = ALGORITHM_LABELS.get(record.get("algorithm_id"), record.get("algorithm_id"))
    molecules = result.get("molecules") or []
    cluster = (prov.get("cluster") or {}) if prov.get("execution") == "compute_canada" else {}
    done = (_t(lang, f"**{label} run complete on Compute Canada (Nibi). Output files downloaded and verified.**",
               f"**{label} 已在 Compute Canada（Nibi）上运行完成，输出文件已下载并验证。**") if cluster
            else _t(lang, f"**{label} run complete. Output files verified.**", f"**{label} 运行完成，输出文件已验证。**"))
    out = [done, "",
           "| # | SMILES | " + _t(lang, "RDKit valid", "RDKit 有效") + " | " + _t(lang, "Conditioning targets (qed / sas / affinity)", "条件目标 (qed / sas / affinity)") + " | " + _t(lang, "Flags", "标记") + " |",
           "|---|---|---|---|---|"]
    for m in molecules:
        t = m.get("conditioning_targets") or {}
        out.append("| {} | {} | {} | {} / {} / {} | {} |".format(
            m.get("index"), _cell(m.get("smiles")) or "—", "yes" if m.get("valid") else "no",
            _fmt(t.get("qed")), _fmt(t.get("sas")), _fmt(t.get("affinity"), 2),
            _cell(", ".join(m.get("flags") or [])) or "—"))
    out += ["", _t(lang, "**Provenance**", "**来源信息**"),
            f"- {_t(lang, 'Run ID', '运行 ID')}: {record.get('run_id')}",
            *([f"- {_t(lang, 'Ran on', '运行位置')}: Compute Canada (Nibi), Slurm job {cluster.get('slurm_job')}, {_t(lang, 'allocation', '分配账户')} {cluster.get('allocation')}",
               f"- {_t(lang, 'GPU (reported by the node)', 'GPU（由节点报告）')}: {cluster.get('gpu')}",
               f"- {_t(lang, 'Remote job folder', '远程作业目录')}: {cluster.get('remote_job_dir')}",
               f"- {_t(lang, 'Transfer check', '传输校验')}: " + _t(lang, "each downloaded file matched the SHA-256 computed on the node; the deployed files were re-checked against the deployment proof before the run",
                                                                      "每个下载文件都与节点上计算的 SHA-256 一致；运行前已对照部署证明重新检查部署文件")] if cluster else []),
            f"- {_t(lang, 'Device (read from output)', '设备（取自输出）')}: {result.get('device')}",
            f"- {_t(lang, 'Seed', '随机种子')}: {result.get('seed')}; {_t(lang, 'diffusion steps', '扩散步数')}: {result.get('diffusion_steps')}",
            f"- {_t(lang, 'Checkpoint', '检查点')}: {result.get('checkpoint')} (SHA-256 {_short(pre.get('checkpoint_sha256'))}…)",
            f"- generate.py SHA-256: {_short(pre.get('generate_py_sha256'))}…",
            f"- {_t(lang, 'Elapsed', '耗时')}: {prov.get('elapsed_seconds')} s" + (_t(lang, " (queue + run)", "（含排队）") if cluster else ""),
            f"- {_t(lang, 'Valid / generated', '有效 / 生成')}: {result.get('num_valid')} / {result.get('num_generated')} ({_fmt(result.get('rdkit_validity_percent'), 1)}%)",
            f"- {_t(lang, 'Validity means', '有效性含义')}: {result.get('validity_definition')}",
            f"- {_t(lang, 'Output folder', '输出目录')}{_t(lang, ' (downloaded copy)', '（已下载副本）') if cluster else ''}: {result.get('output_dir')}",
            *_defaults_lines(lang, prov),
            "", _t(lang, "**Reading these results**", "**如何解读结果**"),
            "- " + _t(lang, "qed / sas / affinity are the conditioning targets the model was given, not measured properties of these molecules.",
                     "qed / sas / affinity 是给模型的条件目标，不是这些分子的实测性质。"),
            "- " + _t(lang, "These are in-silico model outputs. They have not been docked, synthesised or experimentally tested.",
                     "这些是计算机模型输出，未经对接、合成或实验验证。")]
    hist = (record.get("historical_reference") or {}).get("historical_rl_validity_percent")
    if hist is not None:
        out.append("- " + _t(lang, f"The original experiment logged {hist}% validity. That is history, not a metric of this run.",
                              f"原始实验记录的有效率为 {hist}%，这只是历史参考，不是本次运行的指标。"))
    return "\n".join(out)


def failure_reply(lang: str, message: str, code: str | None = None, run_id: str | None = None) -> str:
    detail = " ".join(str(message or "").split())[-600:]
    head = _t(lang, "**The run did not complete. No results were produced.**", "**运行未完成，没有产生结果。**")
    out = [head, ""]
    if code:
        out.append(f"- {_t(lang, 'Error code', '错误代码')}: {code}")
    if detail:
        out.append(f"- {_t(lang, 'Detail', '详情')}: {_cell(detail)}")
    if run_id:
        out.append(f"- {_t(lang, 'Run ID', '运行 ID')}: {run_id}")
    return "\n".join(out)


def mac_plan_reply(lang: str, mapping: Any, digest: str) -> str:
    task = (mapping.native_request or {}).get("task") or {}
    rows = [
        (_t(lang, "Peptides", "肽数量"), task.get("count")),
        (_t(lang, "Maximum length", "最大长度"), task.get("max_length")),
        (_t(lang, "Target organism", "目标菌"), task.get("target")),
        (_t(lang, "Reference data", "参考数据"), _t(lang, "built-in E. coli reference", "内置大肠杆菌参考数据")),
        (_t(lang, "Other settings", "其他设置"), _t(lang, "fixed by MAC-AMP (not editable here)", "由 MAC-AMP 固定（此处不可修改）")),
        (_t(lang, "Expected time", "预计耗时"), _t(lang, "at least about an hour (MAC-AMP enforces a minimum); keep the computer awake and plugged in", "至少约一小时（MAC-AMP 设有最短时间）；请保持电脑唤醒并接通电源")),
        (_t(lang, "Cost", "费用"), _t(lang, "uses your OpenAI key through MAC-AMP; cost is not estimated", "通过 MAC-AMP 使用您的 OpenAI 密钥；不估算费用")),
        (_t(lang, "Plan digest", "计划摘要"), _short(digest)),
    ]
    out = [_t(lang, "**Running MAC-AMP locally.** This request was mapped to the plan below; the run must match it exactly.",
              "**正在本地运行 MAC-AMP。** 请求已映射为下列计划，运行必须与之完全一致。"),
           "", "| " + _t(lang, "Setting", "设置") + " | " + _t(lang, "Value", "值") + " |", "|---|---|"]
    out += [f"| {_cell(k)} | {_cell(v)} |" for k, v in rows]
    out += ["", _t(lang, "Results appear here only after MAC-AMP finishes and its output has been verified.",
                   "只有在 MAC-AMP 完成且输出通过验证后，结果才会显示在这里。")]
    for note in mapping.notes:
        out.append(f"- {note}")
    return "\n".join(out)


def _hours(seconds: Any) -> str:
    if not isinstance(seconds, (int, float)) or isinstance(seconds, bool):
        return "—"
    s = int(seconds)
    return f"{s // 3600}h {s % 3600 // 60:02d}m {s % 60:02d}s"


def mac_result_reply(lang: str, record: Mapping[str, Any]) -> str:
    result = record.get("result") or {}
    prov = record.get("provenance") or {}
    pre = prov.get("preflight") or {}
    policy = pre.get("score_policy") or {}
    thr = policy.get("thresholds") or {}
    out = [_t(lang, "**MAC-AMP run complete. Output verified.**", "**MAC-AMP 运行完成，输出已验证。**"), "",
           "| # | " + _t(lang, "Sequence", "序列") + " | " + _t(lang, "Length", "长度") + " | activity | AMP | "
           + _t(lang, "safety risk", "安全风险") + " | " + _t(lang, "structure", "结构") + " |",
           "|---|---|---|---|---|---|---|"]
    for r in result.get("rows") or []:
        s = r.get("scores") or {}
        out.append("| {} | {} | {} | {} | {} | {} | {} |".format(
            r.get("index"), _cell(r.get("sequence")), r.get("length"),
            _fmt(s.get("activity"), 3), _fmt(s.get("amp"), 3), _fmt(s.get("safety"), 3), _fmt(s.get("structure"), 3)))
    usage = prov.get("api_usage") or {}
    out += ["", _t(lang, "**Provenance**", "**来源信息**"),
            f"- {_t(lang, 'Run ID', '运行 ID')}: {record.get('run_id')}",
            f"- MAC-AMP job: {result.get('job_id')}",
            f"- {_t(lang, 'Target', '目标')}: {result.get('target')}; {_t(lang, 'requested', '请求')}: {result.get('requested_count')}, "
            f"{_t(lang, 'maximum length', '最大长度')}: {result.get('max_length')}",
            f"- {_t(lang, 'Elapsed', '耗时')}: {_hours(prov.get('elapsed_seconds'))}",
            f"- {_t(lang, 'GPU readiness', 'GPU 就绪检查')}: {pre.get('gpu_probe') or '—'} ({_t(lang, 'device name not reported', '未报告设备名称')})",
            f"- {_t(lang, 'OpenAI model used by MAC-AMP', 'MAC-AMP 使用的 OpenAI 模型')}: {pre.get('service_model') or '—'}",
            f"- {_t(lang, 'Checkpoint', '检查点')}: " + (f"{pre.get('checkpoint')} (SHA-256 {_short(pre.get('checkpoint_sha256'))}…)" if pre.get("checkpoint_sha256")
                                                      else _t(lang, "not verified by the app (MAC-AMP checked its own assets)", "应用未验证（由 MAC-AMP 自行检查）")),
            f"- {_t(lang, 'Acceptance thresholds', '接受阈值')}: " + (", ".join(f"{k} {v}" for k, v in thr.items()) or "—")
            + (f" ({policy.get('score_contract')})" if policy.get("score_contract") else ""),
            f"- {_t(lang, 'OpenAI tokens (in / out)', 'OpenAI 令牌（输入 / 输出）')}: {usage.get('input_tokens', '—')} / {usage.get('output_tokens', '—')}",
            f"- {_t(lang, 'Raw result file', '原始结果文件')}: {result.get('artifact_path')}",
            *_defaults_lines(lang, prov),
            "", _t(lang, "**Reading these results**", "**如何解读结果**"),
            "- " + _t(lang, "These are model-predicted scores, not measurements. No peptide has been synthesised or tested. "
                     "Lower safety risk is better; the other scores are higher-is-better.",
                     "这些是模型预测分数，不是实测值。没有任何肽被合成或检测。安全风险越低越好，其余分数越高越好。")]
    return "\n".join(out)


# ---------------------------------------------------------------------------------------------
class ResearchRuntime:
    """Connects authenticated chat turns to the native execution bridge."""

    def __init__(self, bridge: NativeExecutionBridge, provider: Any, connect: Callable[[], Any],
                 *, enable_numeric_objectives: bool = True, macamp_enabled: bool = False,
                 macamp_launcher: Any = None) -> None:
        self.bridge = bridge
        self.macamp_enabled = macamp_enabled
        self.macamp_launcher = macamp_launcher
        self.provider = provider
        self._connect = connect
        # Exact numeric qed/sas/affinity targets are what generate.py conditions on. The mapper
        # still blocks thresholds and ranges. See LLM_SETUP.md for the approval note.
        self.enable_numeric_objectives = enable_numeric_objectives
        self._lock = threading.Lock()
        self._active: str | None = None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="research-run")

    # -- status --------------------------------------------------------------------------------
    def _provider_configured(self) -> bool:
        if getattr(self.provider, "mode", "") != "openai_api":
            return True
        return bool(os.environ.get("OPENAI_API_KEY", "").strip())

    def status(self) -> dict[str, Any]:
        runner = getattr(self.bridge, "cluster_runner", None)
        algorithms: dict[str, Any] = {}
        for aid in sorted(a for a in set(AGENT_ALGORITHMS.values()) if a != "mac_amp" or self.macamp_enabled):
            use_cluster = runner is not None and aid in CLUSTER_ALGORITHMS
            adapter = self.bridge.cluster_adapters.get(aid) if use_cluster else self.bridge.adapters.get(aid)
            try:
                info = adapter.preflight() if adapter else {"ready": False, "reason": "No adapter registered."}
            except Exception as exc:  # preflight must never break the status route
                info = {"ready": False, "reason": f"{type(exc).__name__}: {exc}"[:300]}
            entry: dict[str, Any] = {
                "ready": bool(info.get("ready")),
                "reason": None if info.get("ready") else info.get("reason"),
                "execution": "compute_canada" if use_cluster else "local",
            }
            if use_cluster and info.get("allocation"):
                entry["allocation"] = str(info.get("allocation"))
            algorithms[aid] = entry
        algorithms.setdefault("mac_amp", {"ready": False, "reason": "MAC-AMP is not enabled (set HULAB_MACAMP=1 to turn it on).", "execution": "local"})
        configured = self._provider_configured()
        any_ready = any(v["ready"] for v in algorithms.values())
        status = {"chat_available": configured and any_ready, "provider_configured": configured,
                  "native_execution": True, "algorithms": algorithms}
        if runner is not None:
            try:
                ready = runner.readiness()
            except Exception as exc:  # status must never fail because of the cluster
                ready = {"ready": False, "reason": f"{type(exc).__name__}"}
            status["compute_canada"] = {"available": True, "ready": bool(ready.get("ready")), "reason": ready.get("reason"),
                                        "allocation": str(ready.get("allocation") or ""),
                                        "algorithms": sorted(CLUSTER_ALGORITHMS)}
        else:
            status["compute_canada"] = {"available": False, "ready": False, "reason": "Compute Canada is not attached to this workbench.",
                                        "allocation": "", "algorithms": []}
        return status

    # -- Compute Canada -------------------------------------------------------------------------
    @property
    def cluster(self) -> Any:
        return getattr(getattr(self.bridge, "cluster_runner", None), "service", None)

    def cluster_readiness(self) -> dict[str, Any]:
        runner = getattr(self.bridge, "cluster_runner", None)
        if runner is None:
            return {"ready": False, "reason": "Compute Canada is not attached to this workbench.", "allocation": ""}
        try:
            return dict(runner.readiness())
        except Exception as exc:
            return {"ready": False, "reason": f"Compute Canada could not be checked ({type(exc).__name__}).", "allocation": ""}

    def execution_allowed(self, agent_id: str, execution: str) -> tuple[bool, str]:
        """Can a chat with this agent run there? Chat never trusts a client-supplied algorithm."""
        if execution == "local":
            return True, ""
        if getattr(self.bridge, "cluster_runner", None) is None:
            return False, "Compute Canada is not attached to this workbench."
        if AGENT_ALGORITHMS.get(agent_id or "") not in CLUSTER_ALGORITHMS:
            return False, "Only RL-Diffusion can run on Compute Canada. MAC-AMP stays local."
        return True, ""

    def execution_for(self, agent_id: str) -> str:
        """RL-Diffusion runs only on Compute Canada once it is attached; a stored or client choice cannot change that."""
        if getattr(self.bridge, "cluster_runner", None) is not None and AGENT_ALGORITHMS.get(agent_id) in CLUSTER_ALGORITHMS:
            return "compute_canada"
        return "local"

    # -- MAC-AMP connection (link and key live in memory only) ----------------------------------
    def macamp_credentials(self) -> Any:
        return getattr(self.bridge.adapters.get("mac_amp"), "credentials", None)

    def macamp_connection(self) -> dict[str, Any]:
        creds, adapter = self.macamp_credentials(), self.bridge.adapters.get("mac_amp")
        if not self.macamp_enabled or creds is None or adapter is None:
            return {"enabled": False}
        try:
            info = adapter.preflight()
        except Exception as exc:
            info = {"ready": False, "reason": f"{type(exc).__name__}"}
        launcher = self.macamp_launcher.state() if self.macamp_launcher is not None else {"available": False, "state": "stopped", "detail": ""}
        return {"enabled": True, **creds.status(), "ready": bool(info.get("ready")),
                "reason": None if info.get("ready") else creds.scrub(str(info.get("reason") or "")),
                "launcher": launcher}

    def macamp_start(self) -> None:
        if self.macamp_launcher is None or not self.macamp_launcher.available:
            raise ValueError("MAC-AMP is not installed in this project. Run setup_macamp_vendor.ps1 first.")
        self.macamp_launcher.start()

    def macamp_stop(self) -> str:
        if self.macamp_launcher is None:
            raise ValueError("MAC-AMP is not managed by this app.")
        if any(r.get("algorithm_id") == "mac_amp" and r.get("state") not in TERMINAL_RUN_STATES
               for r in self.bridge.store.list_runs()):
            raise Busy("A MAC-AMP run is in progress; stopping the service now would destroy it.")
        return self.macamp_launcher.stop()

    # -- startup recovery ----------------------------------------------------------------------
    def reconcile(self) -> None:
        """A run cannot survive a server restart. Resolve every turn left in 'running'."""
        with self._connect() as db:
            pending = store.running_turns(db)
        for cid, turn_id, run_id in pending:
            record = None
            if run_id:
                try:
                    record = self.bridge.store.get_run(run_id)
                except NativeError:
                    record = None
            if record and record["state"] == "COMPLETE_VERIFIED":
                state, reply = "complete", result_reply("en", record)
            else:
                if record and record["state"] not in TERMINAL_RUN_STATES:
                    self.bridge.store.update_run(run_id, state="LOST", error_code="APP_RESTARTED",
                                                 error_message="The application stopped before this run finished.")
                state = "interrupted"
                message = "The application stopped before this run finished."
                if record and (record.get("provenance") or {}).get("execution") == "compute_canada":
                    job = str(record.get("external_ref") or "").split(":")[1:2]
                    message += ((f" Slurm job {job[0]} may still be running or may have finished on Nibi; check the Jobs tab in Settings."
                                 if job else " A job may still be running on Nibi; check the Jobs tab in Settings.")
                                + " This app cannot re-attach to it, so its results are not downloaded automatically.")
                else:
                    message += " Check the output folder before relying on any partial files."
                    if record and record.get("algorithm_id") == "mac_amp":
                        message += " MAC-AMP may still be running on the GPU; check its own page before starting another run."
                reply = failure_reply("en", message, "APP_RESTARTED", run_id)
            with self._connect() as db:
                store.finish_turn(db, cid, turn_id, state, reply, run_id)

    # -- one turn ------------------------------------------------------------------------------
    def start_turn(self, cid: str, text: Any, revision: Any, request_id: Any, language: str = "en") -> dict[str, Any]:
        lang = "zh" if language == "zh" else "en"
        if not isinstance(text, str) or not text.strip():
            raise ValueError("Enter a research request.")
        if len(text) > MAX_TEXT:
            raise ValueError(f"Keep the request under {MAX_TEXT} characters.")
        if not isinstance(request_id, str) or not store.REQUEST_ID.fullmatch(request_id):
            raise ValueError("Invalid request identifier.")
        if type(revision) is not int:
            raise ValueError("Invalid revision.")
        text = text.strip()
        if not self._lock.acquire(blocking=False):
            raise Busy("Another research request is being processed.")
        try:
            if self._active is not None:
                raise Busy("A research run is already in progress.")
            with self._connect() as db:
                chat = store.fetch_chat(db, cid)
                if chat is None:
                    raise LookupError("Conversation not found")
                if store.has_request(db, cid, request_id):
                    return chat  # idempotent retry: never interpret or run twice
                if chat.get("runActive"):
                    raise store.Conflict("A research run is still active in this conversation")
                if chat["revision"] != revision:
                    raise store.Conflict("Conversation changed; reload history.")
                if chat.get("pendingPlan"):
                    raise store.Conflict("Confirm or cancel the pending plan first.")
                agent_id = store.draft_agent_id(db, cid) or ""
                algorithm = AGENT_ALGORITHMS.get(agent_id)
                execution = self.execution_for(agent_id)
                if algorithm == "mac_amp" and not self.macamp_enabled:
                    algorithm = None
            if algorithm is None:
                choices = "RL-Diffusion Agent or MAC-AMP Agent" if self.macamp_enabled else "RL-Diffusion Agent"
                raise ValueError(f"This agent is not connected to a verified research runtime. Choose the {choices}.")

            turn_id = uuid.uuid4().hex
            allocation, plan = "", None
            if execution == "compute_canada":
                ok, why = self.execution_allowed(agent_id, execution)
                ready = {"ready": True, "allocation": ""} if not ok else self.cluster_readiness()
                if not ok or not ready.get("ready"):
                    # Checked before interpreting, so nothing is spent and nothing falls back to the local machine.
                    reply = cluster_unavailable_reply(lang, why or ready.get("reason") or "Compute Canada is not ready.")
                    with self._connect() as db:
                        updated, _ = store.begin_turn(db, cid, revision, request_id, turn_id, text, reply, "needs_input", algorithm_id=algorithm)
                    return updated
                allocation = str(ready.get("allocation") or "")

            request = self._interpret(text, algorithm)
            state, reply, mapping, digest, report = "needs_input", "", None, "", None
            report = validate_translation_request(request)
            if not report.valid:
                issues = [str(i) for i in request.get("unresolved", [])] or list(report.errors)
                reply = needs_input_reply(lang, issues)
            elif report.request.get("algorithm_id") != algorithm:
                reply = needs_input_reply(lang, [f"This agent runs {ALGORITHM_LABELS[algorithm]} only."])
            else:
                mapping = self.bridge.map_request(algorithm, report.request)
                if not mapping.runnable:
                    reply = needs_input_reply(lang, list(mapping.blockers))
                else:
                    digest = mapping.digest()
                    if execution == "compute_canada":
                        # A cluster job spends allocation time, so it waits for an explicit confirmation of this exact plan.
                        state = "awaiting_confirmation"
                        reply = plan_reply(lang, algorithm, mapping, digest, execution, allocation, awaiting=True)
                        plan = {"execution": execution, "algorithm_id": algorithm, "digest": digest, "payload": dict(report.request)}
                    else:
                        adapter = self.bridge.adapters.get(algorithm)
                        try:
                            preflight = adapter.preflight() if adapter else {"ready": False, "reason": "No adapter registered."}
                        except Exception as exc:
                            preflight = {"ready": False, "reason": f"{type(exc).__name__}: {exc}"[:300]}
                        if not preflight.get("ready"):
                            reason = str(preflight.get("reason") or f"{ALGORITHM_LABELS[algorithm]} is not ready.")
                            creds = self.macamp_credentials() if algorithm == "mac_amp" else None
                            if creds is not None:
                                reason = creds.scrub(reason)
                            issues = [reason]
                            if algorithm == "mac_amp":
                                issues.append(
                                    _t(
                                        lang,
                                        "Open Settings or the MAC-AMP model page to start/connect MAC-AMP and enter your OpenAI API key.",
                                        "请打开「设置」或 MAC-AMP 模型页面，启动/连接 MAC-AMP 并输入 OpenAI API 密钥。",
                                    )
                                )
                            reply = needs_input_reply(lang, issues)
                        else:
                            state, reply = "running", plan_reply(lang, algorithm, mapping, digest)

            with self._connect() as db:
                updated, duplicate = store.begin_turn(db, cid, revision, request_id, turn_id, text, reply, state,
                                                      algorithm_id=algorithm, request=dict(request), plan=plan)
            if state == "running" and not duplicate:
                self._active = turn_id
                self._executor.submit(self._run, cid, turn_id, algorithm, dict(report.request), digest, lang, "local")
            return updated
        finally:
            self._lock.release()

    def confirm_turn(self, cid: str, turn_id: Any, digest: Any, language: str = "en") -> dict[str, Any]:
        """Submit a waiting Compute Canada plan. ``digest`` must be the one the person was shown."""
        lang = "zh" if language == "zh" else "en"
        if not isinstance(turn_id, str) or not re.fullmatch(r"[0-9a-f]{32}", turn_id) or not isinstance(digest, str):
            raise ValueError("Invalid confirmation.")
        if not self._lock.acquire(blocking=False):
            raise Busy("Another research request is being processed.")
        try:
            if self._active is not None:
                raise Busy("A research run is already in progress.")
            with self._connect() as db:
                plan = store.get_plan(db, cid, turn_id)
            if plan is None:
                raise store.Conflict("This plan is no longer waiting for confirmation.")
            if digest != plan["digest"]:
                raise store.Conflict("The plan changed; reload the conversation before confirming.")
            ready = self.cluster_readiness()
            if not ready.get("ready"):
                # Leaves the plan waiting so it can be confirmed after connecting.
                raise ValueError(ready.get("reason") or "Compute Canada is not ready.")
            algorithm = plan["algorithm_id"]
            mapping = self.bridge.map_request(algorithm, plan["payload"])
            if not mapping.runnable or mapping.digest() != plan["digest"]:
                raise store.Conflict("The plan no longer matches the current limits; send the request again.")
            reply = plan_reply(lang, algorithm, mapping, plan["digest"], plan["execution"], str(ready.get("allocation") or ""))
            with self._connect() as db:
                if not store.confirm_plan(db, cid, turn_id, reply):
                    raise store.Conflict("This plan is no longer waiting for confirmation.")
                chat = store.fetch_chat(db, cid)
            self._active = turn_id
            self._executor.submit(self._run, cid, turn_id, algorithm, dict(plan["payload"]), plan["digest"], lang, plan["execution"])
            return chat
        finally:
            self._lock.release()

    def decline_turn(self, cid: str, turn_id: Any, language: str = "en") -> dict[str, Any]:
        lang = "zh" if language == "zh" else "en"
        if not isinstance(turn_id, str) or not re.fullmatch(r"[0-9a-f]{32}", turn_id):
            raise ValueError("Invalid cancellation.")
        with self._connect() as db:
            before = store.reply_of(db, cid, turn_id)
            if not store.get_plan(db, cid, turn_id):
                raise store.Conflict("This plan is no longer waiting for confirmation.")
            note = _t(lang, "**Cancelled.** Nothing was submitted to Compute Canada and no allocation time was used.",
                      "**已取消。** 未向 Compute Canada 提交任何作业，也未消耗分配时间。")
            if not store.decline_plan(db, cid, turn_id, before + "\n\n" + note):
                raise store.Conflict("This plan is no longer waiting for confirmation.")
            return store.fetch_chat(db, cid)

    def _interpret(self, text: str, algorithm: str) -> dict[str, Any]:
        specs = {algorithm: copy.deepcopy(DEFAULT_ALGORITHM_SPECS[algorithm])}
        specs[algorithm]["description"] = SAMPLE_DESCRIPTIONS[algorithm]
        try:
            return interpret_user_prompt(
                text, specs, provider=self.provider,
                trusted_inputs={"model_ref": MODEL_REFS[algorithm]},
                enable_numeric_objectives=self.enable_numeric_objectives)
        except RuntimeError as exc:  # messages from OpenAIIntentProvider are already credential-free
            raise ProviderUnavailable(str(exc)) from None
        except ValueError:
            raise ProviderUnavailable("The request could not be interpreted. Rephrase it and try again.") from None

    # -- background worker ---------------------------------------------------------------------
    def _run(self, cid: str, turn_id: str, algorithm: str, request: dict[str, Any], digest: str, lang: str,
             execution: str = "local") -> None:
        run_id = str(uuid.uuid4())
        state, reply = "failed", ""
        try:
            with self._connect() as db:
                store.link_run(db, cid, turn_id, run_id)
            self.bridge.start_run(algorithm_id=algorithm, request_payload=request, confirmed_plan_digest=digest,
                                  conversation_id=cid, turn_id=turn_id, run_id=run_id, execution=execution)
            polled = self.bridge.wait_run(run_id)
            record = polled if polled["state"] in TERMINAL_RUN_STATES else self.bridge.collect_run(run_id)
            if record["state"] == "COMPLETE_VERIFIED":
                state, reply = "complete", result_reply(lang, record)
            else:
                reply = failure_reply(lang, record.get("error_message") or "", record.get("error_code") or record["state"], run_id)
        except NativeError as exc:
            reply = failure_reply(lang, self._stored_error(run_id) or str(exc), self._stored_code(run_id) or type(exc).__name__, run_id)
        except Exception as exc:  # includes subprocess timeouts; never leave the turn 'running'
            reply = failure_reply(lang, self._stored_error(run_id) or f"{type(exc).__name__}: {exc}",
                                  self._stored_code(run_id) or "RESEARCH_RUN_ERROR", run_id)
        finally:
            try:
                with self._connect() as db:
                    store.finish_turn(db, cid, turn_id, state, reply or failure_reply(lang, "Unknown error."), run_id)
            finally:
                self._active = None

    def _stored(self, run_id: str) -> Mapping[str, Any] | None:
        try:
            return self.bridge.store.get_run(run_id)
        except Exception:
            return None

    def _stored_error(self, run_id: str) -> str | None:
        rec = self._stored(run_id)
        return rec.get("error_message") if rec else None

    def _stored_code(self, run_id: str) -> str | None:
        rec = self._stored(run_id)
        return rec.get("error_code") if rec else None

    # -- verified native run readouts (read-only, strictly contained inside runs_dir) ----------
    def _sdf_path_for(self, record: Mapping[str, Any]) -> Path | None:
        if record.get("algorithm_id") != "rl_diffusion" or record.get("state") != "COMPLETE_VERIFIED":
            return None
        out_raw = (record.get("result") or {}).get("output_dir")
        if not isinstance(out_raw, str) or not out_raw.strip():
            return None
        try:
            runs_root = self.bridge.settings.runs_dir.resolve()
            out_dir = Path(out_raw)
            if out_dir.is_symlink():
                return None
            sdf = out_dir / "molecules.sdf"
            if sdf.is_symlink():
                return None
            resolved = sdf.resolve(strict=True)
            if not resolved.is_relative_to(runs_root) or not resolved.is_file():
                return None
            size = resolved.stat().st_size
            if size <= 0 or size > MAX_SDF_BYTES:
                return None
            return resolved
        except (OSError, RuntimeError, ValueError):
            return None

    def _public_run_summary(self, record: Mapping[str, Any]) -> dict[str, Any]:
        prov = record.get("provenance") or {}
        cluster = prov.get("cluster") if isinstance(prov.get("cluster"), Mapping) else {}
        res = record.get("result") if isinstance(record.get("result"), Mapping) else {}
        summary: dict[str, Any] = {
            "run_id": record.get("run_id"),
            "algorithm_id": record.get("algorithm_id"),
            "state": record.get("state"),
            "execution": str(prov.get("execution") or "local"),
            "created_at": record.get("created_at"),
            "updated_at": record.get("updated_at"),
            "elapsed_seconds": prov.get("elapsed_seconds"),
            "has_sdf": self._sdf_path_for(record) is not None,
        }
        if record.get("algorithm_id") == "rl_diffusion":
            summary.update({
                "num_generated": res.get("num_generated"),
                "num_valid": res.get("num_valid"),
                "rdkit_validity_percent": res.get("rdkit_validity_percent"),
                "condition_overrides": dict(res.get("condition_overrides") or {}),
                "seed": res.get("seed"),
                "device": res.get("device"),
                "gpu": res.get("gpu") or cluster.get("gpu"),
                "cluster_job": res.get("cluster_job") or cluster.get("slurm_job"),
            })
        elif record.get("algorithm_id") == "mac_amp":
            summary.update({
                "target": res.get("target"),
                "requested_count": res.get("requested_count"),
                "max_length": res.get("max_length"),
            })
        if record.get("error_code"):
            summary["error_code"] = record.get("error_code")
        return summary

    def _public_run_detail(self, record: Mapping[str, Any]) -> dict[str, Any]:
        prov = record.get("provenance") or {}
        pre = prov.get("preflight") if isinstance(prov.get("preflight"), Mapping) else {}
        cluster = prov.get("cluster") if isinstance(prov.get("cluster"), Mapping) else {}
        res = dict(record.get("result") or {}) if isinstance(record.get("result"), Mapping) else None
        if res is not None:
            res.pop("output_dir", None)
            res.pop("artifact_path", None)
        safe_prov: dict[str, Any] = {
            "execution": str(prov.get("execution") or "local"),
            "elapsed_seconds": prov.get("elapsed_seconds"),
            "notes": list(prov.get("notes") or []),
            "checkpoint": pre.get("checkpoint"),
            "checkpoint_sha256": pre.get("checkpoint_sha256"),
        }
        if cluster:
            safe_prov["cluster"] = {
                k: cluster.get(k) for k in ("execution", "slurm_job", "gpu", "torch", "allocation", "time_limit", "elapsed_includes_queue")
                if cluster.get(k) is not None
            }
        return {
            "run_id": record.get("run_id"),
            "algorithm_id": record.get("algorithm_id"),
            "state": record.get("state"),
            "execution": safe_prov["execution"],
            "created_at": record.get("created_at"),
            "updated_at": record.get("updated_at"),
            "mapped_request": dict(record.get("mapped_request") or {}),
            "result": res,
            "provenance": safe_prov,
            "historical_reference": record.get("historical_reference"),
            "error_code": record.get("error_code"),
            "error_message": record.get("error_message"),
            "has_sdf": self._sdf_path_for(record) is not None,
        }

    def list_native_runs(self, algorithm_id: str | None = None, limit: int = 20) -> list[dict[str, Any]]:
        bounded = max(1, min(int(limit), 50))
        records = self.bridge.store.list_runs(limit=min(200, bounded * 4 if algorithm_id else bounded))
        out = []
        for rec in records:
            if algorithm_id and rec.get("algorithm_id") != algorithm_id:
                continue
            out.append(self._public_run_summary(rec))
            if len(out) >= bounded:
                break
        return out

    def get_native_run(self, run_id: str) -> dict[str, Any]:
        if not isinstance(run_id, str) or not RUN_ID_RE.fullmatch(run_id):
            raise LookupError("Run not found")
        try:
            rec = self.bridge.store.get_run(run_id)
        except NativeNotFound:
            raise LookupError("Run not found") from None
        return self._public_run_detail(rec)

    def read_native_run_sdf(self, run_id: str) -> bytes:
        if not isinstance(run_id, str) or not RUN_ID_RE.fullmatch(run_id):
            raise LookupError("SDF not available")
        try:
            rec = self.bridge.store.get_run(run_id)
        except NativeNotFound:
            raise LookupError("SDF not available") from None
        sdf = self._sdf_path_for(rec)
        if sdf is None:
            raise LookupError("SDF not available")
        data = sdf.read_bytes()
        if not data or len(data) > MAX_SDF_BYTES:
            raise LookupError("SDF not available")
        return data

    def close(self) -> None:
        self._executor.shutdown(wait=False, cancel_futures=True)
        self.bridge.close()
