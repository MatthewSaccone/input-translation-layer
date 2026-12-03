import json
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread

import check_demo as demo


@contextmanager
def server(responses):
    received = []
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            received.append((self.path, self.headers.get('Authorization'), self.headers.get('Cookie')))
            status, media, raw = responses.get(self.path, (404, 'text/plain', b''))
            self.send_response(status)
            self.send_header('Content-Type', media)
            self.send_header('Content-Length', str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)
        def log_message(self, *args):
            pass
    httpd = ThreadingHTTPServer(('127.0.0.1', 0), Handler)
    thread = Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        yield httpd.server_port, received
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join()


def fixture_responses(mode='openai_api'):
    health = (200, 'application/json', b'{"status":"ok","mode":"mock_review","execution_ready":false}')
    return {
        '/health': health,
        '/local-review-api/health': health,
        '/local-review-api/chat/capabilities': (200, 'application/json', json.dumps({'mode': mode, 'examples': [], 'execution_ready': False}).encode()),
        '/': (200, 'text/html', b'HU LAB landing-body /platform/home.js'),
        '/assistant.html': (200, 'text/html', b'Agent Builder id="composer" /chat/reference-entry.js'),
        '/workspace.html': (200, 'text/html', b'id="workspace" /platform/workspace.js'),
        '/chat/reference-entry.js': (200, 'text/javascript', b'export {};'),
        '/platform/workspace.js': (200, 'application/javascript', b'export {};'),
    }


def use_port(monkeypatch, port):
    monkeypatch.setattr(demo, 'BACKEND_PORT', port)
    monkeypatch.setattr(demo, 'FRONTEND_PORT', port)


def test_running_check_all_passes_without_credentials(monkeypatch, capsys):
    with server(fixture_responses()) as (port, received):
        use_port(monkeypatch, port)
        assert demo.main([]) == 0
    assert received == [(c.path, None, None) for c in demo.checks()]
    output = capsys.readouterr().out
    assert '8/8 local HTTP checks passed' in output
    assert 'Not checked: browser rendering, OpenAI credentials/connectivity' in output


def test_offline_mode_must_match(monkeypatch, capsys):
    with server(fixture_responses('offline_fixture')) as (port, _):
        use_port(monkeypatch, port)
        assert demo.main([]) == 1
        assert '[FAIL] Configured interpretation mode' in capsys.readouterr().out
        assert demo.main(['--offline']) == 0


def test_wrong_health_identity_and_html_fallback_fail(monkeypatch, capsys):
    responses = fixture_responses()
    responses['/health'] = (200, 'application/json', b'{"status":"ok","mode":"mock_review","execution_ready":true}')
    responses['/chat/reference-entry.js'] = (200, 'text/html', b'fallback')
    with server(responses) as (port, _):
        use_port(monkeypatch, port)
        assert demo.main([]) == 1
    output = capsys.readouterr().out
    assert '[FAIL] Backend and review storage' in output
    assert '[FAIL] Agent Builder entry module: Unexpected response type' in output
    assert '6/8 local HTTP checks passed' in output


def test_redirect_not_followed_and_error_body_not_printed(monkeypatch, capsys):
    responses = fixture_responses()
    responses['/assistant.html'] = (302, 'text/html', b'private-response-body')
    responses['/local-review-api/health'] = (503, 'application/json', b'private-response-body')
    with server(responses) as (port, received):
        use_port(monkeypatch, port)
        assert demo.main([]) == 1
    assert len(received) == 8
    output = capsys.readouterr().out
    assert 'HTTP 302' in output and 'HTTP 503' in output
    assert 'private-response-body' not in output


def test_malformed_and_oversized_response(monkeypatch):
    responses = fixture_responses()
    responses['/health'] = (200, 'application/json', b'not json')
    responses['/local-review-api/health'] = (200, 'application/json', b' ' * (demo.MAX_JSON + 1))
    with server(responses) as (port, _):
        use_port(monkeypatch, port)
        assert demo.probe(demo.checks()[0]) == 'Malformed application response'
        assert demo.probe(demo.checks()[1]) == 'Response exceeds check limit'


def test_local_connection_unavailable(monkeypatch):
    def fail(*args, **kwargs):
        raise OSError('private error')
    monkeypatch.setattr(demo.http.client.HTTPConnection, 'request', fail)
    assert demo.probe(demo.checks()[0]) == 'Local connection unavailable or interrupted'
