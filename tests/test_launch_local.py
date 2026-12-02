import json
import socket
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from threading import Thread
from types import SimpleNamespace
import pytest
import launch_local as launcher


def test_commands_are_fixed_and_use_existing_database(tmp_path):
    root=tmp_path/'path with spaces'/'input-translation-layer'
    backend, frontend=launcher.commands(root,'python.exe','node.exe')
    assert backend[:2]==['python.exe',str(root/'run_review_api.py')]
    assert backend[backend.index('--database')+1]==str(root/'data/review-jobs.sqlite3')
    assert backend[backend.index('--openai-model')+1]=='gpt-4o-mini'
    assert backend[backend.index('--rl-diffusion-dir')+1]==str(root.parent/'a_undergraduate')
    assert backend[backend.index('--mac-amp-dir')+1]==str(root.parent/'macamp-ready2use-main')
    assert frontend==['node.exe',str(root/'frontend/node_modules/vite/bin/vite.js'),'--config','vite.config.mjs']
    assert '--openai' not in launcher.commands(root,'python','node',offline=True)[0]


def test_frontend_environment_removes_secrets():
    assert launcher.frontend_environment({'Path':'path','TEMP':'tmp','OPENAI_API_KEY':'secret','MAC_AMP_ACCESS_TOKEN':'secret','NODE_OPTIONS':'danger','VITE_KEY':'secret'})=={'Path':'path','TEMP':'tmp'}


def test_port_conflict():
    with socket.socket() as s:
        s.bind(('127.0.0.1',0)); s.listen()
        assert not launcher.port_available(s.getsockname()[1])


def test_health_requires_review_identity():
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            body={'status':'ok','mode':'mock_review','execution_ready':False} if self.path=='/health' else {'status':'ok'}
            self.send_response(200); self.send_header('Content-Type','application/json'); self.end_headers(); self.wfile.write(json.dumps(body).encode())
    server=HTTPServer(('127.0.0.1',0),Handler); thread=Thread(target=server.serve_forever,daemon=True); thread.start()
    try:
        assert launcher.health_ok(server.server_port,'/health')
        assert not launcher.health_ok(server.server_port,'/bad')
    finally:
        server.shutdown(); server.server_close(); thread.join()


def test_startup_failure_stops_only_owned_processes(tmp_path,monkeypatch):
    created=[]; stopped=[]; checked=[]
    def start(argv,cwd,env=None):
        proc=SimpleNamespace(argv=argv,env=env); created.append(proc); return proc
    def wait(proc,port,path):
        checked.append((port,path))
        if port==launcher.FRONTEND_PORT: raise RuntimeError('fixture failure')
    monkeypatch.setattr(launcher,'start_child',start)
    monkeypatch.setattr(launcher,'wait_ready',wait)
    monkeypatch.setattr(launcher,'stop_owned',stopped.append)
    assert launcher.run(tmp_path,['backend'],['frontend'])==1
    assert checked==[(8765,'/health'),(5173,'/local-review-api/health')]
    assert stopped==created[::-1]


def test_backend_failure_prevents_frontend(tmp_path,monkeypatch):
    created=[]; stopped=[]
    def start(*args): created.append(object()); return created[-1]
    def fail(*args): raise RuntimeError('fixture failure')
    monkeypatch.setattr(launcher,'start_child',start); monkeypatch.setattr(launcher,'wait_ready',fail); monkeypatch.setattr(launcher,'stop_owned',stopped.append)
    assert launcher.run(tmp_path,['backend'],['frontend'])==1
    assert len(created)==1 and stopped==created


def test_ctrl_c_cleanup(tmp_path,monkeypatch):
    created=[]; stopped=[]
    def start(*args): created.append(SimpleNamespace(poll=lambda:None)); return created[-1]
    def interrupt(*args): raise KeyboardInterrupt
    monkeypatch.setattr(launcher,'start_child',start); monkeypatch.setattr(launcher,'wait_ready',lambda *args:None); monkeypatch.setattr(launcher,'stop_owned',stopped.append); monkeypatch.setattr(launcher.time,'sleep',interrupt)
    assert launcher.run(tmp_path,['backend'],['frontend'])==0
    assert stopped==created[::-1]


def test_owned_child_can_be_stopped(tmp_path):
    proc=launcher.start_child([sys.executable,'-c','import time; time.sleep(30)'],tmp_path)
    try:
        launcher.stop_owned(proc)
        assert proc.poll() is not None
    finally:
        if proc.poll() is None: proc.kill(); proc.wait()


def test_preflight_detects_missing_dependencies_and_port(tmp_path, monkeypatch):
    monkeypatch.setattr(launcher.shutil, 'which', lambda name: 'node.exe')
    monkeypatch.setattr(launcher.importlib.util, 'find_spec', lambda name: None if name == 'openai' else object())
    monkeypatch.setattr(launcher, 'port_available', lambda port: port != 8765)
    _,errors=launcher.preflight(tmp_path)
    assert any('openai' in e for e in errors) and any('8765' in e for e in errors)
    assert any('vite' in e for e in errors)
    for filename in ('run_review_api.py','frontend/vite.config.mjs','frontend/node_modules/vite/bin/vite.js'):
        p=tmp_path/filename; p.parent.mkdir(parents=True,exist_ok=True);p.write_text('fixture')
    monkeypatch.setattr(launcher,'port_available',lambda port:True)
    assert launcher.preflight(tmp_path,offline=True)==('node.exe',[])
