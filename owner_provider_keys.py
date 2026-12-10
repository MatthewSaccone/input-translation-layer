"""Local owner credential management and fixed metadata-only provider checks.
Not an inference provider or runtime credential resolver.
"""
import hashlib
import sys
import threading

import httpx
from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.concurrency import run_in_threadpool

PROVIDERS = ('openai', 'anthropic')


def os_vault():
    # Select an explicit OS credential store; never fall back to a file backend.
    if sys.platform == 'win32':
        from keyring.backends.Windows import WinVaultKeyring
        return WinVaultKeyring()
    if sys.platform == 'darwin':
        from keyring.backends.macOS import Keyring
        return Keyring()
    raise RuntimeError('Supported OS credential vault not available')


def namespace(state, user):
    identity = str(state.resolve()) + '\0' + user['email'].casefold()
    return 'HU LAB personal settings ' + hashlib.sha256(identity.encode()).hexdigest()


def valid_key(value):
    return isinstance(value, str) and 8 <= len(value) <= 2048 and all(33 <= ord(c) <= 126 for c in value)


def metadata_check(provider, key):
    if provider == 'openai':
        url = 'https://api.openai.com/v1/models'
        headers = {'Authorization': 'Bearer ' + key}
    elif provider == 'anthropic':
        url = 'https://api.anthropic.com/v1/models'
        headers = {'x-api-key': key, 'anthropic-version': '2023-06-01'}
    else:
        raise ValueError('Unknown provider')
    try:
        with httpx.Client(trust_env=False, follow_redirects=False, timeout=10) as client:
            # No prompt, tool definition, or conversation is transmitted. Do not
            # read or return provider response bodies or exception details.
            with client.stream('GET', url, headers=headers) as response:
                status = response.status_code
        return ('metadata_accessible' if status == 200 else
                'credential_rejected' if status in (401, 403) else
                'rate_limited' if status == 429 else 'unavailable')
    except Exception:
        return 'unavailable'


def register_personal_key_routes(app, state, current, unauthorized, body_json,
                                 vault_factory=os_vault, check=metadata_check):
    lock = threading.Lock()

    def operation(provider, user, action, key=None):
        if not lock.acquire(timeout=15):
            return JSONResponse({'error': 'Credential operation busy'}, 409)
        try:
            try:
                vault = vault_factory()
                service = namespace(state, user)
                if action == 'save':
                    vault.set_password(service, provider, key)
                elif action == 'remove':
                    if vault.get_password(service, provider) is not None:
                        vault.delete_password(service, provider)
                saved = vault.get_password(service, provider)
            except Exception:
                return JSONResponse({'error': 'OS credential vault unavailable'}, 503)
            result = {'provider': provider, 'configured': bool(saved)}
            if action == 'check':
                try:
                    status = check(provider, saved) if saved else 'not_configured'
                except Exception:
                    status = 'unavailable'
                result['status'] = status if status in {
                    'metadata_accessible', 'credential_rejected', 'rate_limited',
                    'unavailable', 'not_configured'} else 'unavailable'
            return result
        finally:
            lock.release()

    def not_found():
        return JSONResponse({'error': 'Unknown provider'}, 404)

    @app.get('/api/hulab/personal-provider-keys/{provider}')
    async def status(provider: str, req: Request):
        user = current(req)
        if not user: return unauthorized()
        if provider not in PROVIDERS: return not_found()
        return await run_in_threadpool(operation, provider, user, 'status')

    @app.put('/api/hulab/personal-provider-keys/{provider}')
    async def save(provider: str, req: Request):
        user = current(req)
        if not user: return unauthorized()
        if provider not in PROVIDERS: return not_found()
        try:
            data = await body_json(req)
            if set(data) != {'key'} or not valid_key(data['key']): raise ValueError()
        except (ValueError, UnicodeError, RecursionError):
            return JSONResponse({'error': 'Invalid key format'}, 400)
        return await run_in_threadpool(operation, provider, user, 'save', data['key'])

    @app.delete('/api/hulab/personal-provider-keys/{provider}')
    async def remove(provider: str, req: Request):
        user = current(req)
        if not user: return unauthorized()
        if provider not in PROVIDERS: return not_found()
        return await run_in_threadpool(operation, provider, user, 'remove')

    @app.post('/api/hulab/personal-provider-keys/{provider}/check')
    async def test(provider: str, req: Request):
        user = current(req)
        if not user: return unauthorized()
        if provider not in PROVIDERS: return not_found()
        try:
            data = await body_json(req)
            if set(data) != {'check'} or data['check'] is not True: raise ValueError()
        except (ValueError, UnicodeError, RecursionError):
            return JSONResponse({'error': 'Explicit check required'}, 400)
        return await run_in_threadpool(operation, provider, user, 'check')
