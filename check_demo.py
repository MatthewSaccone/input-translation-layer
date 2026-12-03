"""Read-only smoke check for an already running local HU LAB review application."""
import argparse
from dataclasses import dataclass
import http.client
import json
import multiprocessing as mp
import time
from typing import Callable

from launch_local import BACKEND_PORT, FRONTEND_PORT

MAX_JSON = 64 * 1024
MAX_ASSET = 2 * 1024 * 1024
TIMEOUT = 3
WORKER_DEADLINE = 30


@dataclass(frozen=True)
class Check:
    name: str
    port: int
    path: str
    content_types: tuple[str, ...]
    maximum: int
    validate: Callable[[bytes], bool]
    remedy: str


def json_object(raw):
    value = json.loads(raw)
    if not isinstance(value, dict):
        raise ValueError('Expected JSON object')
    return value


def review_health(raw):
    value = json_object(raw)
    return (value.get('status') == 'ok' and value.get('mode') == 'mock_review'
            and value.get('execution_ready') is False)


def review_capabilities(raw, expected_mode):
    value = json_object(raw)
    return (value.get('mode') == expected_mode
            and value.get('execution_ready') is False
            and isinstance(value.get('examples'), list))


def markers(*expected):
    return lambda raw: all(marker in raw for marker in expected)


def checks(offline=False):
    mode = 'offline_fixture' if offline else 'openai_api'
    health = ('application/json',)
    html = ('text/html',)
    js = ('text/javascript', 'application/javascript')
    return (
        Check('Backend and review storage', BACKEND_PORT, '/health', health, MAX_JSON,
              review_health, 'Check the launcher output and restart the local review backend.'),
        Check('Frontend API proxy', FRONTEND_PORT, '/local-review-api/health', health, MAX_JSON,
              review_health, 'Check that both application processes are running on the expected ports.'),
        Check('Configured interpretation mode', FRONTEND_PORT, '/local-review-api/chat/capabilities', health, MAX_JSON,
              lambda raw: review_capabilities(raw, mode),
              'Use -Offline for a launcher started with -Offline; otherwise restart in the intended mode.'),
        Check('Landing page', FRONTEND_PORT, '/', html, MAX_ASSET,
              markers(b'HU LAB', b'landing-body', b'/platform/home.js'),
              'Restore frontend/index.html and restart Vite.'),
        Check('Agent Builder page', FRONTEND_PORT, '/assistant.html', html, MAX_ASSET,
              markers(b'Agent Builder', b'id="composer"', b'/chat/reference-entry.js'),
              'Restore the current Agent Builder frontend and restart Vite.'),
        Check('Shared workspace page', FRONTEND_PORT, '/workspace.html', html, MAX_ASSET,
              markers(b'id="workspace"', b'/platform/workspace.js'),
              'Restore the shared workspace frontend and restart Vite.'),
        Check('Agent Builder entry module', FRONTEND_PORT, '/chat/reference-entry.js', js, MAX_ASSET,
              lambda raw: bool(raw.strip()), 'Check the frontend source and Vite startup output.'),
        Check('Shared workspace module', FRONTEND_PORT, '/platform/workspace.js', js, MAX_ASSET,
              lambda raw: bool(raw.strip()), 'Check the frontend source and Vite startup output.'),
    )


def probe(check):
    # No redirects, cookies, authorization, environment proxy or user-supplied URL.
    # Never print response bodies, headers or exception payloads.
    conn = http.client.HTTPConnection('127.0.0.1', check.port, timeout=TIMEOUT)
    try:
        conn.request('GET', check.path, headers={'Accept': ', '.join(check.content_types),
                                                 'Connection': 'close'})
        response = conn.getresponse()
        if response.status != 200:
            return f'HTTP {response.status}'
        media = response.getheader('Content-Type', '').split(';', 1)[0].strip().lower()
        if media not in check.content_types:
            return 'Unexpected response type'
        raw = response.read(check.maximum + 1)
        if len(raw) > check.maximum:
            return 'Response exceeds check limit'
        if not check.validate(raw):
            return 'Unexpected application response'
        return None
    except (OSError, http.client.HTTPException):
        return 'Local connection unavailable or interrupted'
    except (ValueError, TypeError, RecursionError):
        return 'Malformed application response'
    finally:
        conn.close()


# Two fixed, read-only check groups. No command, path, prompt, or arbitrary
# callable can be supplied by the user. Workers never touch job state.
def _backend_checks(offline, sender):
    _send_checks(checks(offline)[:3], sender)


def _workspace_checks(offline, sender):
    _send_checks(checks(offline)[3:], sender)


def _send_checks(plan, sender):
    try:
        sender.send([probe(check) for check in plan])
    except Exception:
        # Do not disclose exception details or response contents.
        pass
    finally:
        sender.close()


def _read_worker(receiver, count, deadline):
    failure = ['Background check did not return a valid report'] * count
    try:
        if not receiver.poll(max(0, deadline - time.monotonic())):
            return ['Background check timed out'] * count
        result = receiver.recv()
        if (not isinstance(result, list) or len(result) != count
                or any(item is not None and (not isinstance(item, str)
                       or len(item) > 120) for item in result)):
            return failure
        return result
    except (EOFError, OSError):
        return failure


def background_checks(offline=False):
    """Run only the built-in HTTP checks in two independent local processes."""
    ctx = mp.get_context('spawn')  # same start method on Windows and Linux
    workers = []
    results = []
    deadline = time.monotonic() + WORKER_DEADLINE
    try:
        for name, target, count in (
            ('backend', _backend_checks, 3), ('workspace', _workspace_checks, 5)
        ):
            receiver, sender = ctx.Pipe(duplex=False)
            proc = ctx.Process(target=target, args=(offline, sender),
                               name=f'hu-lab-readiness-{name}', daemon=True)
            try:
                proc.start()
            except (OSError, RuntimeError):
                receiver.close()
                sender.close()
                results.append((None, count))
                continue
            sender.close()
            workers.append((proc, receiver))
            results.append((receiver, count))
            print(f'[WORKER] {name} checks started (PID {proc.pid})', flush=True)
        return [item for receiver, count in results for item in (
            _read_worker(receiver, count, deadline) if receiver is not None
            else ['Background check could not start'] * count
        )]
    finally:
        for proc, receiver in workers:
            receiver.close()
            proc.join(timeout=0.2)
            if proc.is_alive():
                proc.terminate()
                proc.join(timeout=1)
            if proc.is_alive():
                proc.kill()
                proc.join(timeout=1)
            if not proc.is_alive():
                proc.close()


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true', help='Expect the offline fixture interpretation mode')
    parser.add_argument('--background', action='store_true', help='Run fixed readiness checks in independent processes')
    args = parser.parse_args(argv)
    print('HU LAB demo check (running application; read-only)')
    print('Expected interpretation: ' + ('offline fixtures' if args.offline else 'OpenAI configuration'))
    failures = 0
    plan = checks(args.offline)
    outcomes = background_checks(args.offline) if args.background else (probe(check) for check in plan)
    for check, failure in zip(plan, outcomes):
        if failure is None:
            print(f'[PASS] {check.name}', flush=True)
        else:
            failures += 1
            print(f'[FAIL] {check.name}: {failure}. {check.remedy}', flush=True)
    print(f'{len(plan) - failures}/{len(plan)} local HTTP checks passed.')
    print('Not checked: browser rendering, OpenAI credentials/connectivity, native scientific execution or scientific validity.')
    if not failures:
        print('Open http://127.0.0.1:5173/assistant.html for manual rehearsal.')
    return 1 if failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
