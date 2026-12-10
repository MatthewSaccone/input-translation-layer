"""Authenticated loopback client and in-memory credentials for MAC-AMP."""
from __future__ import annotations

import json
import os
import re
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Mapping


class MacAmpServiceError(RuntimeError):
    """Raised when MAC-AMP cannot be reached or rejects a request."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        raise MacAmpServiceError(f"MAC-AMP attempted an HTTP {code} redirect; refusing to follow redirects.")


def macamp_enabled(env: Mapping[str, str] | None = None) -> bool:
    merged = dict(os.environ)
    if env:
        merged.update(env)
    raw = str(merged.get("HULAB_MACAMP") or "").strip().lower()
    if not raw:
        return True
    return raw in {"1", "true", "yes", "on"}

def parse_macamp_link(raw_link: str) -> tuple[str, str]:
    """Validate a MAC-AMP startup URL and return (base_url, bearer_token)."""
    text = str(raw_link or "").strip()
    if not text:
        raise ValueError("MAC-AMP link is required.")
    parsed = urllib.parse.urlsplit(text)
    if parsed.scheme != "http" or parsed.hostname not in {"127.0.0.1", "localhost"} or not parsed.port:
        raise ValueError("MAC-AMP link must be a local http://127.0.0.1:<port>/#access_token=... URL.")
    if parsed.username or parsed.password or parsed.query:
        raise ValueError("MAC-AMP link must not include URL credentials or query parameters.")
    frag = urllib.parse.parse_qs(parsed.fragment, keep_blank_values=False)
    tokens = frag.get("access_token") or []
    token = tokens[0].strip() if tokens else ""
    if not token or not re.fullmatch(r"[A-Za-z0-9._~+/-]+=*", token):
        raise ValueError("MAC-AMP link is missing a valid #access_token=... fragment.")
    base_url = f"http://{parsed.hostname}:{parsed.port}"
    return base_url, token


class MacAmpCredentials:
    """Holds MAC-AMP connection link/token and OpenAI key in process memory only."""

    def __init__(
        self,
        *,
        link: str | None = None,
        api_key: str | None = None,
        package_dir: Path | None = None,
    ) -> None:
        self._lock = threading.Lock()
        self._base_url: str | None = None
        self._token: str | None = None
        self._api_key: str | None = None
        self.package_dir: Path | None = package_dir
        if link is not None and str(link).strip():
            self.set(link=link)
        if api_key is not None and str(api_key).strip():
            self.set(api_key=api_key)

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "MacAmpCredentials":
        merged = dict(os.environ)
        if env:
            merged.update(env)
        raw_dir = str(merged.get("HULAB_MACAMP_DIR") or "").strip()
        pkg = Path(raw_dir) if raw_dir else None
        return cls(
            link=merged.get("MAC_AMP_LINK"),
            api_key=merged.get("MAC_AMP_OPENAI_KEY"),
            package_dir=pkg,
        )

    def set(self, *, link: str | None = None, api_key: str | None = None) -> None:
        new_base: str | None = None
        new_token: str | None = None
        new_key: str | None = None
        if link is not None:
            if not link.strip():
                raise ValueError("MAC-AMP link cannot be empty.")
            new_base, new_token = parse_macamp_link(link)
        if api_key is not None:
            cleaned = api_key.strip()
            if not cleaned or any(ord(c) < 32 or ord(c) == 127 for c in cleaned):
                raise ValueError("Invalid OpenAI API key.")
            new_key = cleaned
        with self._lock:
            if new_base is not None:
                self._base_url = new_base
                self._token = new_token
            if new_key is not None:
                self._api_key = new_key

    def clear(self) -> None:
        with self._lock:
            self._base_url = None
            self._token = None
            self._api_key = None

    def snapshot(self) -> tuple[str | None, str | None, str | None]:
        with self._lock:
            return self._base_url, self._token, self._api_key

    def api_key(self) -> str | None:
        with self._lock:
            return self._api_key

    def status(self) -> dict[str, bool]:
        with self._lock:
            return {
                "link_set": bool(self._base_url and self._token),
                "key_set": bool(self._api_key),
            }

    def scrub(self, text: str) -> str:
        out = str(text or "")
        with self._lock:
            secrets = [s for s in (self._token, self._api_key) if s]
        for secret in secrets:
            out = out.replace(secret, "[REDACTED]")
        out = re.sub(r"sk-[A-Za-z0-9_-]{12,}", "[REDACTED]", out)
        out = re.sub(r"access_token=[^&\s]+", "access_token=[REDACTED]", out)
        return out

    def __repr__(self) -> str:
        st = self.status()
        return f"MacAmpCredentials(link_set={st['link_set']}, key_set={st['key_set']})"


class MacAmpClient:
    """Loopback HTTP client enforcing MAC-AMP Bearer auth and X-MAC-AMP POST headers."""

    def __init__(self, credentials: MacAmpCredentials) -> None:
        self.credentials = credentials
        self._opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            _NoRedirect(),
        )

    def call(
        self,
        method: str,
        path: str,
        body: Mapping[str, Any] | None = None,
        timeout: float = 30.0,
    ) -> dict[str, Any]:
        base_url, token, _ = self.credentials.snapshot()
        if not base_url or not token:
            raise MacAmpServiceError("The MAC-AMP link is not set. Start MAC-AMP and enter the link it prints.")
        if not path.startswith("/"):
            path = "/" + path
        url = f"{base_url}{path}"
        upper = method.upper()
        headers: dict[str, str] = {
            "Authorization": f"Bearer {token}",
            "Accept": "application/json",
        }
        data: bytes | None = None
        if upper == "POST":
            headers["X-MAC-AMP"] = "1"
            headers["Content-Type"] = "application/json"
            data = json.dumps(dict(body or {})).encode("utf-8")
        elif body is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(dict(body)).encode("utf-8")

        req = urllib.request.Request(url=url, data=data, headers=headers, method=upper)
        try:
            with self._opener.open(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8", errors="replace")
        except MacAmpServiceError:
            raise
        except urllib.error.HTTPError as exc:
            detail = self.credentials.scrub(exc.read().decode("utf-8", errors="replace"))[:300]
            if exc.code in {401, 403}:
                raise MacAmpServiceError(
                    "MAC-AMP rejected the access token (HTTP 401/403). Re-copy the current startup link from MAC-AMP."
                ) from None
            raise MacAmpServiceError(f"MAC-AMP HTTP {exc.code} on {path}: {detail}") from None
        except urllib.error.URLError as exc:
            reason = self.credentials.scrub(str(exc.reason))
            raise MacAmpServiceError(f"Could not reach MAC-AMP at {base_url}: {reason}") from None
        except TimeoutError as exc:
            raise MacAmpServiceError(f"MAC-AMP request to {path} timed out: {exc}") from None

        if not raw.strip():
            return {}
        try:
            parsed = json.loads(raw)
        except ValueError as exc:
            raise MacAmpServiceError(f"MAC-AMP returned invalid JSON from {path}: {exc}") from None
        if not isinstance(parsed, dict):
            raise MacAmpServiceError(f"MAC-AMP returned unexpected payload type from {path}.")
        return parsed
