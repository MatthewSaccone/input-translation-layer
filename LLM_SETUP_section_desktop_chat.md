## 73. Desktop app: enable Agent Chat research execution (2026-12-10)

**Cause.** `desktop/review-shell.cjs` always launched `owner_workbench.py --no-research` and required the "algorithm execution not connected" banner, so no research runtime existed in the desktop window and chat returned `research_chat_unavailable`. The environment allowlist also dropped project settings such as `HULAB_MACAMP`.

**Change.** `launchSpec(root, platform, env, {research=true})` omits `--no-research` by default and `waitForReview(child, timeout, ready)` requires the "native algorithm execution attached" banner (fails closed otherwise). `HULAB_DESKTOP_REVIEW_ONLY=1` restores review-only mode. `childEnvironment` forwards `HULAB_MACAMP*`, `HULAB_NUMERIC_OBJECTIVES`, `OPENAI_MODEL`, never names ending `_KEY/_SECRET/_PASSWORD`. Files: `desktop/main.cjs`, `desktop/review-shell.cjs`, `desktop/tests/review-shell.test.cjs`, `desktop/README.md`.

**Tests.** `node --test desktop/tests/review-shell.test.cjs`: 14 passed in the author's sandbox (synthetic fixtures only). Not yet verified: live Electron start, a real chat run in the desktop window.

**Limitations.** Local execution only; Compute Canada chat routing, per-chat environment selection and remote algorithm deployment are not implemented. Sandbox cannot run Electron.
