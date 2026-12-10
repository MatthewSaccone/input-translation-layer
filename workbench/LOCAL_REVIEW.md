# HU LAB React workbench — local review integration

The original research-team React source, artwork, translations and themes are copied from the supplied workbench snapshot. The old `frontend/` and its tests remain untouched. This local preview is not the deployed authenticated platform. It supplies a synthetic local preview session, disables provider key use, and does not forward native, model, cluster, upload or account requests. Browser-local agent/workflow definitions and UI state remain separate from old SQLite chat records.

Start with `python launch_workbench.py` from the parent application repository (after installing dependencies). Open http://127.0.0.1:4173/ and navigate normally. Settings shows aggregate counts and an explicitly loaded, read-only history browser for legacy conversation titles and original user messages. No raw review payloads, effective prompts, scientific artifacts or job controls are returned. The local preview is not a private multi-user service: use only on a trusted computer. Stop the old app and the original desktop preview first to avoid port conflicts. Use `--frontend-only` if you only need the UI. Use `--check` to check local prerequisites. The old launcher is not invoked or changed.

Do not deploy this local preview as authentication. Real authentication, provider connections, desktop/cluster functions, old conversation migration and native scientific integration are outside this patch. No `vercel.json`, deployment scripts, private backend configuration, native runner packages or node_modules are imported. Use the upstream deployment workflow and access controls for production work.

Saved review history is accessible through Settings or the Agent Chat sidebar shortcut. Load / refresh history, filter by title, and select a conversation. Hide history clears displayed records from React state. No legacy conversation is imported, resumed, edited or replayed.

## Startup and text conversation backups

The primary application now uses the local account backend on port 4174. Follow the root README for current startup and authentication instructions. This document describes only the retained preview mode.

Windows preview: `./start.ps1 -Preview -Check`, then `./start.ps1 -Preview`. macOS/Linux preview: `python launch_workbench.py --check`, then `python launch_workbench.py`. Use the printed loopback URL (port 4173). Preview checks: `./check_demo.ps1 -Preview -Background` or `python check_workbench.py --background`. Frontend-only checks are also available. These check local HTTP behavior, not browser rendering or scientific execution.

The legacy `launch_local.py`, `check_demo.py`, `frontend/`, database and tests remain retained pending functional parity. Preview does not provide a private authenticated session. It is intended for a trusted local machine only.

Settings → Local review system → Local text conversation backups: load eligible direct chats from the current browser and choose one to save. The service saves immutable text-only snapshots in `data/workbench-chat-archive.sqlite3` (not the original review database), deduplicated by digest. Limits: 200 snapshots, up to 100 messages, 8,000 characters per message, 128 KiB per request. Chats with tools, pending actions, attachments, or oversized content are ineligible. No automatic upload, active-session restoration, native result ingestion, replay, or deletion is performed. The backup database is not encrypted by the application; keep it private and exclude it from shared source archives. Only trusted local users should use this preview. A per-launch server-to-server token authorizes archive requests; no provider credentials are passed to the workbench. A standalone `npm run dev` or frontend-only launch cannot write backups. Old history is still read-only.

The preview startup and archival functions do not provide real authentication or live research execution. Account mode is separate, with real local single-owner authentication and text persistence, but research execution is not connected there either. No React source styles, assets, themes or locale providers were replaced.

## Verification scope

Run `python -m pytest tests/test_workbench_review_api.py tests/test_workbench_chat_archive.py tests/test_check_workbench.py tests/test_review_storage.py tests/test_reported_outcome.py -q`, `npm --prefix workbench test`, and `npm --prefix workbench run build`. The selected UI translation tests exclude the upstream executable-agent example import test, whose examples are not imported by this migration. Full Vite dependency installation, build and visual testing of this patch require local verification.
