"""Read-only protocol tests using a loopback fixture, never a research model."""
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
from threading import Thread

import pytest
from fastapi.testclient import TestClient
from core.mac_amp_connection import MacAmpConnection
from core.review_api import create_app


@contextmanager
def fixture(payload, code=200, content_type='application/json'):
    calls = []
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            calls.append((self.command, self.path, self.headers.get('Authorization')))
            self.send_response(code)
            self.send_header('Content-Type', content_type)
            self.send_header('Location', 'http://example.invalid/')
            self.end_headers()
            self.wfile.write(json.dumps(payload).encode())
        def log_message(self, *args): pass
    server = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    worker = Thread(target=server.serve_forever, daemon=True)
    worker.start()
    try:
        yield server.server_port, calls
    finally:
        server.shutdown()
        server.server_close()
        worker.join()


def test_unconfigured_does_not_connect(tmp_path):
    with TestClient(create_app(tmp_path/'db'), base_url='http://127.0.0.1:8765') as c:
        assert c.get('/integrations/mac-amp/status').json()['status']=='not_configured'
        assert c.get('/health').json()['execution_ready'] is False


@pytest.mark.parametrize('preview,ready,missing,expected', [(True,True,[],False),(False,True,[],True),(False,False,['private-path'],False)])
def test_readiness_filtered(tmp_path, preview, ready, missing, expected):
    with fixture({'preview':preview,'readiness':{'ready':ready,'missing':missing},'private':'do-not-relay'}) as (port,calls):
        connection=MacAmpConnection(port,'test-token')
        with TestClient(create_app(tmp_path/'db',mac_amp_connection=connection),base_url='http://127.0.0.1:8765') as c:
            response=c.get('/integrations/mac-amp/status')
            assert response.json()['native_ready'] is expected
            assert response.json()['execution_enabled'] is False
            assert response.json()['missing_count']==len(missing)
            assert all(s not in response.text for s in ('test-token','private-path','do-not-relay'))
            assert c.post('/integrations/mac-amp/status',headers={'X-Review-Mode':'mock'}).status_code==405
            assert c.get('/integrations/mac-amp/status',headers={'Origin':'https://example.invalid'}).status_code==403
        assert calls==[('GET','/api/info','Bearer test-token')]
        assert 'test-token' not in repr(connection)


@pytest.mark.parametrize('code,expected', [(401,'unauthorized'),(302,'unexpected_response'),(200,'unexpected_response')])
def test_errors_not_forwarded(code,expected):
    with fixture({'secret':'do-not-relay'},code) as (port,calls):
        r=MacAmpConnection(port,'test-token').status()
        assert r['status']==expected and r['native_ready'] is None
        assert len(calls)==1


def test_config_rejects_invalid_token_and_port():
    with pytest.raises(ValueError): MacAmpConnection(8766,'bad\r\nheader')
    with pytest.raises(ValueError): MacAmpConnection(0,'token')
