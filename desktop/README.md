# HU LAB Desktop Review

> **Update 2026-12-10:** the shell now starts the backend with native research execution attached by default, so Agent Chats can run the same verified local runs as the browser workbench. Set `HULAB_DESKTOP_REVIEW_ONLY=1` before launching to get the old non-executing review mode. Project settings `HULAB_MACAMP*`, `HULAB_NUMERIC_OBJECTIVES` and `OPENAI_MODEL` are forwarded to the backend; provider keys are not (the backend reads `OPENAI_API_KEY` from the project's git-ignored `.env`). Chat runs locally only; Compute Canada routing for chat is not implemented. The older review-only wording below applies to review-only mode.

This is a cross-platform Electron desktop shell for the existing authenticated local HU LAB workspace. It opens the existing React interface in a normal desktop window. The existing backend is started only with its non-executing review mode; scientific execution and model deployment are not enabled by this shell. The Compute Canada settings window supports explicitly confirmed Nibi diagnostic submissions only. Browser-mode startup and research code are not changed.

The original HU LAB macOS project uses Swift and a native macOS target; this separate shell shares the React interface across Windows and macOS. This is a desktop launcher/installer, not a self-contained distribution of the Python backend. The source folder and its platform-specific environment must remain available. Do not copy a Windows `.venv` to macOS. The desktop app uses a separate browser profile; the existing owner database is unchanged, but browser-local agents and settings are not automatically migrated. Sign in with the existing owner account.

## Prerequisites

- Trusted local `input-translation-layer` checkout with `owner_workbench.py`, the existing `--no-research` mode and `workbench/`.
- Existing project `.venv` and installed root Python dependencies on the current OS.
- Existing local owner account and installed workbench npm dependencies.
- Node.js 22+ (prefer the project's supported Node release) and npm. Node must be discoverable by the launched local Python process. The shell adds standard Homebrew and system paths on macOS; custom version-manager paths may require opening the development shell from Terminal.
- Port 4174 free. Close any other HU LAB instance before launching this desktop shell.

The first npm install requires internet access for the Electron and packaging dependencies. No automated publishing or hosting is configured.

## Windows development and installer

Run from the root of the existing repository in PowerShell:

```powershell
npm --prefix .\desktop install
npm --prefix .\desktop test
npm --prefix .\desktop start
```

Close the app before packaging:

```powershell
npm --prefix .\desktop run dist:win
Get-ChildItem .\desktop\dist\*.exe
```

This targets a Windows x64 NSIS installer. It packages the launcher only, not the repository, models, `.venv`, Node installation or user data. The installed app asks for the existing project folder on first launch.

## macOS development and installer

On the Mac, use its own checkout and environment. Run from that repository root in Terminal:

```sh
npm --prefix desktop install
npm --prefix desktop test
npm --prefix desktop start
```

Close the app before packaging:

```sh
npm --prefix desktop run dist:mac
ls desktop/dist/*.dmg
```

This targets a DMG containing a `.app`, built for the build Mac's architecture. Build and test on Apple Silicon and Intel separately if both are needed. Code signing and notarization for external distribution must be configured by the project owners. Do not treat an unsigned development artifact as a release-ready installer.

## Behaviour and limitations

- The launcher validates the selected source folder and requires the pre-existing review-only startup flag. It refuses a busy port instead of attaching to an unknown service. Readiness requires both the backend's explicit review-mode message and its loopback server startup message. If later revisions change these messages, the launcher fails closed rather than silently connecting.
- The renderer has no Node integration, native IPC bridge or shell access. Context isolation, sandboxing, local-only navigation and permission denial are enabled. External links and network requests from this shell are blocked; some original external resources therefore will not work here.
- The launcher does not pass provider secret environment variables to the child. It does not manage, copy or migrate personal keys.
- Closing the window stops the child process started by this shell. Abrupt OS termination and actual Windows/macOS process cleanup have not been tested.
- This shell is not an HPC connector. It does not submit or monitor cluster jobs, manage SSH credentials, transfer model assets or run scientific algorithms. Those features are not included.
- Native UI, live startup, packaging, signing, macOS Python compatibility, and existing browser-local settings migration must be verified on the target machines. The included tests exercise the launcher with synthetic fixtures and do not start the actual backend or Electron.
- Commit the locally generated `desktop/package-lock.json` after successful dependency installation; this patch does not contain a generated lockfile. Do not commit `desktop/node_modules/` or `desktop/dist/`.

## References

- Electron security guidance: https://www.electronjs.org/docs/latest/tutorial/security/
- Electron releases: https://releases.electronjs.org/
- electron-builder packaging: https://www.electron.build/docs/

## Nibi diagnostic settings

Install the optional Python dependency in the project environment (`python -m pip install -r requirements-hpc.txt`). Open Settings → Compute Canada, save a Nibi profile with the Alliance username, GPU allocation and existing private-key path, then Connect. Approve the interactive Duo challenge. The trusted host key must already exist in the OS user's OpenSSH `known_hosts`. Submit one H100 diagnostic explicitly, monitor its queue state, and download a finished job's log to a new filename. Closing the settings window disconnects SSH but does not cancel submitted jobs. Reconnect using the same saved profile and allocation to recover its locally registered job history. The history is in `hpc-jobs.sqlite` under Electron userData; terminal-submitted jobs are not imported. Only Nibi diagnostic execution is implemented, not algorithm dispatch.
