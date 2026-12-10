"""Start the React review preview and optional local history/archive service."""
import argparse
import importlib.util
import json
import os
from pathlib import Path
import shutil
import secrets
import socket
import subprocess
import sys
import time
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
FRONTEND = ROOT / 'workbench'


def available(port):
    try:
        with socket.socket() as sock:
            if os.name == 'nt':
                sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            sock.bind(('127.0.0.1', port))
        return True
    except OSError:
        return False


def child_env():
    # Prevent inherited provider credentials and arbitrary VITE_* settings.
    allowed = {'path','systemroot','windir','systemdrive','comspec','pathext','temp','tmp','tmpdir','home','userprofile','appdata','localappdata','homedrive','homepath','programdata','programfiles','programfiles(x86)','lang','lc_all','term','number_of_processors','processor_architecture'}
    return {key:value for key,value in os.environ.items() if key.lower() in allowed}


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frontend-only',action='store_true',help='Show the original UI without the local database summary service')
    parser.add_argument('--check',action='store_true',help='Check prerequisites without starting processes')
    args=parser.parse_args()
    errors=[]
    node=shutil.which('node')
    if not node: errors.append('Node.js is not on PATH.')
    if not (FRONTEND/'node_modules/vite/bin/vite.js').is_file(): errors.append('Run npm --prefix workbench ci first.')
    if not args.frontend_only:
        for module in ('fastapi','uvicorn'):
            if importlib.util.find_spec(module) is None: errors.append('Missing Python dependency: '+module)
    for port in ([4173] if args.frontend_only else [8765,4173]):
        if not available(port): errors.append(f'Port {port} is in use. Stop the old application/preview before starting.')
    if errors:
        print('\n'.join(errors),file=sys.stderr);return 1
    if args.check:
        print('Workbench prerequisites present; review-only preview.');return 0
    children=[]
    environment=child_env()
    if not args.frontend_only:
        environment["HULAB_ARCHIVE_TOKEN"]=secrets.token_urlsafe(32)
    def start(cmd,cwd):
        child=subprocess.Popen(cmd,cwd=cwd,env=environment,shell=False)
        children.append(child);return child
    def wait(child,url,expected):
        deadline=time.monotonic()+60
        while time.monotonic()<deadline:
            if child.poll() is not None: raise RuntimeError(f'Process exited: {child.returncode}')
            try:
                with urlopen(url,timeout=1) as response:
                    if response.status==200 and expected(json.loads(response.read(65536))): return
            except (OSError, ValueError, AttributeError): pass
            time.sleep(.25)
        raise RuntimeError('Local service did not become ready: '+url)
    try:
        if not args.frontend_only:
            backend=start([sys.executable,str(ROOT/'workbench_review_api.py')],ROOT)
            wait(backend,'http://127.0.0.1:8765/health',lambda d:d.get('status')=='ok' and d.get('mode')=='review_only' and d.get('execution_enabled') is False)
        frontend=start([node,str(FRONTEND/'scripts/local-review-preview.mjs')],FRONTEND)
        wait(frontend,'http://127.0.0.1:4173/api/auth/get-session',lambda d:d.get('user',{}).get('id')=='local-preview')
        print('Open http://127.0.0.1:4173/ — local preview; Ctrl+C stops both services.',flush=True)
        while all(child.poll() is None for child in children): time.sleep(.25)
        return 1
    except KeyboardInterrupt: return 0
    except (OSError,RuntimeError) as error:
        print(str(error),file=sys.stderr);return 1
    finally:
        for child in reversed(children):
            if child.poll() is None:
                child.terminate()
                try: child.wait(timeout=5)
                except subprocess.TimeoutExpired: child.kill();child.wait(timeout=5)

if __name__=='__main__':
    raise SystemExit(main())
