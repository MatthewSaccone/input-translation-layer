"""Read-only checks for an already running React workbench. No model or provider requests."""
from __future__ import annotations
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from urllib.request import Request, urlopen
from urllib.error import HTTPError

FRONT = 'http://127.0.0.1:4173'
BACK = 'http://127.0.0.1:8765'


def response(url, headers=None):
    with urlopen(Request(url, headers=headers or {}), timeout=8) as result:
        # The checker only reads small health payloads and frontend entry HTML.
        return result.status, result.read(256 * 1024), result.headers.get('Content-Type', '')


def json_check(url, predicate, headers=None):
    status, body, _ = response(url, headers)
    return status == 200 and predicate(json.loads(body))


def is_review(data):
    return data.get('mode') == 'review_only' and data.get('execution_enabled') is False


def check_suite(frontend_only=False):
    checks = [
        ('React entry page', lambda: (lambda r: r[0] == 200 and 'text/html' in r[2] and b'<html' in r[1].lower())(response(FRONT+'/'))),
        ('Local preview session', lambda: json_check(FRONT+'/api/auth/get-session', lambda d: d.get('user', {}).get('id') == 'local-preview')),
        ('Provider disabled in preview', lambda: json_check(FRONT+'/api/platform/openai', lambda d: d.get('configured') is False)),
        ('Foreign origin blocked', lambda: blocked(FRONT+'/api/auth/get-session', {'Origin':'https://untrusted.invalid'}, 403)),
    ]
    if not frontend_only:
        checks.extend([
            ('Local review backend', lambda: json_check(BACK+'/health', lambda d: is_review(d) and d.get('status') == 'ok')),
            ('Database summary proxy', lambda: json_check(FRONT+'/api/hulab/review-summary', lambda d: is_review(d) and d.get('storage') in ('available','not_present','unavailable'))),
            ('Saved history proxy', lambda: json_check(FRONT+'/api/hulab/history', lambda d: is_review(d) and d.get('storage') in ('available','not_present','unavailable'), {'X-HULAB-History':'1'})),
            ('Chat archive connection', lambda: json_check(FRONT+'/api/hulab/chat-archive', lambda d: isinstance(d.get('archives'),list), {'X-HULAB-Archive':'1'})),
            ('Direct archive access blocked', lambda: blocked(BACK+'/chat-archive', {}, 403)),
        ])
    return checks


def blocked(url, headers, expected):
    try:
        response(url, headers)
        return False
    except HTTPError as error:
        return error.code == expected


def run_check(item):
    name, fn = item
    try:
        return name, bool(fn())
    except (OSError, ValueError, TypeError, AttributeError):
        return name, False


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--frontend-only', action='store_true')
    parser.add_argument('--background', action='store_true', help='Run independent HTTP checks concurrently')
    parser.add_argument('--offline', action='store_true', help='Compatibility option; preview is always offline')
    args=parser.parse_args()
    checks=check_suite(args.frontend_only)
    if args.background:
        with ThreadPoolExecutor(max_workers=4) as pool:
            results=list(pool.map(run_check, checks))
    else:
        results=list(map(run_check, checks))
    for name, ok in results:
        print(f'[{"PASS" if ok else "FAIL"}] {name}')
    passed=sum(ok for _,ok in results)
    print(f'{passed}/{len(results)} workbench HTTP checks passed.')
    print('Not checked: browser rendering, real authentication, provider connectivity, native execution or scientific validity.')
    return 0 if passed==len(results) else 1

if __name__=='__main__':
    raise SystemExit(main())
