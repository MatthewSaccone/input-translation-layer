# HU LAB — CS4470Y Input Translation Layer

## Project scope

The application combines the research team's React workbench with the capstone team's Python input translation, validation and adapter code. The intended chat is a dedicated research-request interface, not a general-purpose chatbot. The authenticated workbench currently has no connected scientific execution path. Existing research code and the legacy interface are retained separately; their presence is not evidence of a working end-to-end pipeline.

## First-time setup

Install Python 3.11 and a compatible Node.js/npm environment. From the repository root in Windows PowerShell:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm --prefix .\workbench ci
.\start.ps1 -CreateOwner
```

Create the local owner only on a new installation. Existing account data is retained. Use an isolated local account, not production HU LAB credentials. The account database lives outside the repository and is not encrypted by the application.

## Start the primary application

```powershell
.\start.ps1 -Check
.\start.ps1
```

Open http://127.0.0.1:4174/ and sign in. Stop with Ctrl+C. In another terminal, run `.\check_demo.ps1 -Background` for anonymous readiness checks. These do not verify scientific execution or make provider requests.

On macOS/Linux, after creating and activating a Python virtual environment and installing the same dependencies, use `python owner_workbench.py --create-owner` (first installation only), `python owner_workbench.py --check`, and `python owner_workbench.py`. Use `python check_account_workbench.py --background` in another terminal. macOS/Linux startup has not been verified on a physical target machine in this cleanup.

## Supported PowerShell commands

| Command | Purpose |
| --- | --- |
| `.\start.ps1` | Start the primary account workbench (4174) |
| `.\start.ps1 -Check` | Check prerequisites without launching |
| `.\start.ps1 -CreateOwner` | Provision a new local owner only |
| `.\start.ps1 -Preview` | Start the retained review preview (4173) |
| `.\start.ps1 -FrontendOnly` | Start the UI-only preview |
| `.\check_demo.ps1 -Background` | Check running account mode |
| `.\check_demo.ps1 -Preview -Background` | Check running preview |
| `.\check_demo.ps1 -FrontendOnly -Background` | Check running UI-only preview |

`-Check` can also be combined with `-Preview` or `-FrontendOnly` for prerequisite checks. The separate `start_account_workbench.ps1` and `start_workbench.ps1` wrappers were consolidated into `start.ps1`. The unused `-Offline` and `-NoNative` PowerShell switches were removed; they did not change primary account-mode behavior. The account workbench and preview remain non-executing as before.

## Preview fallback

`.\start.ps1 -Preview` starts the React review-only preview on port 4173. Use `.\check_demo.ps1 -Preview -Background` to check it. This is not real authentication. See [local review notes](workbench/LOCAL_REVIEW.md). The old `frontend/` and its legacy launcher/tests remain intact pending functional parity.

## Verification

```powershell
.\.venv\Scripts\python.exe -m pytest tests/test_owner_workbench.py tests/test_owner_completion.py tests/test_owner_agent_selection.py tests/test_owner_run_inventory.py tests/test_workbench_review_api.py tests/test_workbench_chat_archive.py tests/test_check_workbench.py -q
npm --prefix .\workbench test
npm --prefix .\workbench run build
```

The targeted tests and readiness checks are not a scientific validation suite. Do not share API keys, `.env` files, local databases, environment folders, `node_modules`, or generated outputs. Keep any server-side provider credentials in the ignored root environment configuration, never in workbench environment files. Provider metadata checks do not establish generation access.

## Repository organization

- `workbench/`: primary React UI, artwork, locale/theme support and local preview scripts.
- `owner_workbench.py`, `owner_chat_store.py`: local account application and text persistence.
- `core/`, `llm/`, `contracts/`, `adapters/`, `integrations/`: existing input pipeline and supporting research interfaces.
- `workbench_review_api.py`, `workbench_history.py`, `workbench_chat_archive.py`: local review fallback services.
- `frontend/`, `launch_local.py`, `check_demo.py`: retained legacy fallback and related tests.
- `LLM_SETUP.md`: single implementation history; historical startup notes may be superseded by this README.

Original HU LAB's separately maintained backend is not required to start this local account application. Real shared authentication, full frontend/backend functional parity and scientific execution verification remain outstanding.

## Cleanup scope

The detached avatar artwork gallery and full-resolution source portraits were removed; in-app thumbnails and imported portraits remain. Editor modernization scaffolding is not part of the application. The legacy frontend, adapters, scientific implementations, research assets, test evidence, and fallback services remain until their replacements are verified.
