"""Foreground launcher for the existing loopback review API and Vite UI.
No dependency installation, research subprocesses, or credential inspection.
"""
import argparse
import http.client
import importlib.util
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import time

from core.location_preferences import load_preferences
from core.integration_manager import resolve_directory, load_declarations

ROOT = Path(__file__).resolve().parent
BACKEND_PORT = 8765
FRONTEND_PORT = 5173
MAC_PORT = 8766


def frontend_environment(environ):
    # Do not inherit backend API keys, tokens, or configuration variables.
    allowed = {'path', 'systemroot', 'windir', 'systemdrive', 'comspec', 'pathext',
               'temp', 'tmp', 'tmpdir', 'home', 'userprofile', 'appdata', 'localappdata',
               'homedrive', 'homepath', 'programdata', 'programfiles', 'programfiles(x86)',
               'lang', 'lc_all', 'term', 'number_of_processors', 'processor_architecture'}
    return {k: v for k, v in environ.items() if k.lower() in allowed}


def port_available(port):
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            if os.name == 'nt':
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            sock.bind(('127.0.0.1', port))
        return True
    except OSError:
        return False


def commands(root, python, node, offline=False, mac_directory=None, rl_directory=None):
    root = Path(root).resolve()
    mac, _ = resolve_directory(root, 'mac_amp', mac_directory)
    rl, _ = resolve_directory(root, 'rl_diffusion', rl_directory)
    backend = [str(python), str(root / 'run_review_api.py'), '--database', str(root / 'data/review-jobs.sqlite3'),
               '--mac-amp-port', str(MAC_PORT), '--mac-amp-dir', str(mac), '--rl-diffusion-dir', str(rl)]
    if not offline:
        backend.extend(['--openai', '--openai-model', 'gpt-4o-mini'])
    frontend = [str(node), str(root / 'frontend/node_modules/vite/bin/vite.js'), '--config', 'vite.config.mjs']
    return backend, frontend


def preflight(root, offline=False):
    root = Path(root)
    errors = []
    node = shutil.which('node')
    if not node:
        errors.append('Node.js is not on PATH.')
    for name in ('run_review_api.py', 'frontend/vite.config.mjs', 'frontend/node_modules/vite/bin/vite.js'):
        if not (root / name).is_file():
            errors.append(f'Missing {name}. Restore source or run npm --prefix .\\frontend install for Vite.')
    for name in ('fastapi', 'uvicorn', 'pydantic', 'yaml') + (() if offline else ('dotenv', 'openai')):
        if importlib.util.find_spec(name) is None:
            errors.append(f'Python dependency missing: {name}. Install requirements.txt into the application .venv.')
    for port in (BACKEND_PORT, FRONTEND_PORT):
        if not port_available(port):
            errors.append(f'Port {port} is occupied or unavailable. Stop the existing application server first.')
    return node, errors


def health_ok(port, path):
    conn = http.client.HTTPConnection('127.0.0.1', port, timeout=1)
    try:
        conn.request('GET', path, headers={'Accept': 'application/json'})
        response = conn.getresponse()
        if response.status != 200 or response.getheader('Content-Type', '').split(';')[0] != 'application/json':
            return False
        raw = response.read(4097)
        if len(raw) > 4096:
            return False
        data = json.loads(raw)
        return isinstance(data, dict) and data.get('status') == 'ok' and data.get('mode') == 'mock_review' and data.get('execution_ready') is False
    except (OSError, http.client.HTTPException, ValueError):
        return False
    finally:
        conn.close()


def wait_ready(process, port, path, timeout=45):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f'Application process exited during startup (code {process.returncode}).')
        if health_ok(port, path):
            return
        time.sleep(0.25)
    raise RuntimeError(f'Health check timed out on port {port}. Review the server output above.')


def stop_owned(process):
    if process.poll() is not None:
        return
    try:
        process.terminate()
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=5)
    except ProcessLookupError:
        pass


def start_child(argv, cwd, env=None):
    # Start the actual Python/Node processes directly, not shell/npm wrappers.
    group = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == 'nt' else {'start_new_session': True}
    return subprocess.Popen(argv, cwd=cwd, env=env, shell=False, **group)


def run(root, backend, frontend):
    children = []
    try:
        print('Starting local backend...', flush=True)
        children.append(start_child(backend, root))
        wait_ready(children[0], BACKEND_PORT, '/health')
        print('Starting local frontend...', flush=True)
        children.append(start_child(frontend, root / 'frontend', frontend_environment(os.environ)))
        wait_ready(children[1], FRONTEND_PORT, '/local-review-api/health')
        print('Ready: http://127.0.0.1:5173/\nAgent Builder: http://127.0.0.1:5173/assistant.html\nPress Ctrl+C to stop both application processes.', flush=True)
        while True:
            if any(p.poll() is not None for p in children):
                raise RuntimeError('An application process exited. Stopping the remaining application process.')
            time.sleep(0.5)
    except KeyboardInterrupt:
        print('\nStopping local application...', flush=True)
        return 0
    except (OSError, RuntimeError) as exc:
        # Startup failures are local operator messages, never browser responses.
        print(f'Launch failed: {exc}', file=sys.stderr, flush=True)
        return 1
    finally:
        for process in reversed(children):
            try:
                stop_owned(process)
            except (OSError, subprocess.TimeoutExpired):
                print('Could not stop an owned application process; check the local process list.', file=sys.stderr, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='Check local prerequisites without starting servers')
    parser.add_argument('--offline', action='store_true', help='Use offline example interpretation instead of OpenAI')
    parser.add_argument('--mac-amp-dir', type=Path)
    parser.add_argument('--rl-diffusion-dir', type=Path)
    args = parser.parse_args()
    try:
        declarations = load_declarations(ROOT)
        load_preferences(ROOT, {d.algorithm_id for d in declarations})
        mac, mac_mode = resolve_directory(ROOT, 'mac_amp', args.mac_amp_dir)
        rl, rl_mode = resolve_directory(ROOT, 'rl_diffusion', args.rl_diffusion_dir)
    except (ValueError, OSError, RuntimeError) as exc:
        parser.error(str(exc))
    print('Interpretation: ' + ('offline examples' if args.offline else 'OpenAI gpt-4o-mini'))
    print('MAC-AMP package directory: ' + ('present' if mac.is_dir() else 'unavailable') + f' ({mac_mode})')
    print('RL-Diffusion package directory: ' + ('present' if rl.is_dir() else 'unavailable') + f' ({rl_mode})')
    print('Scientific execution remains disabled. Research services are not started.')
    node, errors = preflight(ROOT, args.offline)
    for error in errors:
        print(error, file=sys.stderr)
    if errors:
        return 1
    if args.check:
        print('Application prerequisites present and ports available. API credentials and native runtimes not verified.')
        return 0
    backend, frontend = commands(ROOT, sys.executable, node, args.offline, args.mac_amp_dir, args.rl_diffusion_dir)
    return run(ROOT, backend, frontend)


if __name__ == '__main__':
    raise SystemExit(main())
