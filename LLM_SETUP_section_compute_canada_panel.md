## 74. Settings → Compute Canada panel works in the Windows workbench/desktop app (2026-12-10)

**Cause.** `ComputeCanadaPanel.jsx` posts to `/api/local/compute-canada`, which only the macOS app/preview server implemented, so the owner backend answered 404 and the panel showed "Open the updated HU LAB macOS app".

**Change.** New `core/execution/cluster_service.py` (`ClusterService`) is owned by the backend process, so the single authenticated SSH session survives page navigation and settings changes; Disconnect/exit never cancels Slurm jobs. `owner_workbench.py` adds an authenticated, same-origin `POST /api/local/compute-canada`. Panel additions: SSH key file field, in-panel key-passphrase/Duo prompt (answers go to the SSH transport only, never stored/logged/returned), allocation list (`sacctmgr`), confirmed "Submit H100 diagnostic", job refresh/cancel/log, job history in `compute-canada-jobs.sqlite3` beside the owner database, non-secret settings in `compute-canada.json`.

**Limits.** Nibi only; host key must already be in `~/.ssh/known_hosts`. Model deployment buttons are shown as unavailable (no remote algorithm environments are deployed); no algorithm runs on the cluster and chat is not routed to it. Requires `pip install -r requirements-hpc.txt`.

**Tests.** `tests/test_cluster_service.py`: 11 passed with a fake SSH (prompt flow, secrets not persisted, cancel, submit/refresh/cancel/log, restart, injection/validation, connection loss, disconnect keeps jobs). FastAPI TestClient smoke: 401 signed out, 200/400 signed in. JS: panel passes esbuild + eslint no-undef; not rendered in a browser. Live Nibi/Duo not tested.
