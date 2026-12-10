"""Connection to a running MAC-AMP service (mac_amp_app/server.py), loopback only.

Two pieces:

* ``MacAmpCredentials`` holds the launch link (which carries the access token) and the OpenAI key
  that MAC-AMP needs for a real run. Both live in memory only: they are never written to disk, to
  the run database, to provenance, to a reply or to an error message.
* ``MacAmpClient`` sends authenticated JSON requests to that service. It never uses a system proxy
  and never follows a redirect, so the token and the key cannot leave this computer.
"""
from __future__ import annotations

import http.client
import json
import os
import threading
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any, Mapping

ENV_LINK = "HULAB_MACAMP_LINK"
ENV_KEY = "MAC_AMP_OPENAI_KEY"
ENV_DIR = "HULAB_MACAMP_DIR"
ENV_ENABLE = "HULAB_MACAMP"
ENV_HOME = "HULAB_MACAMP_HOME"
ENV_AUTOSTART = "HULAB_MACAMP_AUTOSTART"
LOOPBACK_HOSTS = {"127.0.0.1", "localhost"}


class MacAmpServiceError(Exception):
    """The MAC-AMP service could not be reached or refused a request."""


def macamp_enabled(env: Mapping[str, str] | None = None) -> bool:
    return str((env if env is not None else os.environ).get(ENV_ENABLE, "")).strip() == "1"


LAUNCHER_RELATIVE = Path("deployment") / "windows" / "launcher.ps1"


def resolve_home(root: Path, env: Mapping[str, str] | None = None) -> Path | None:
    """Folder holding MAC-AMP's release bundle: HULAB_MACAMP_HOME, else <repo>/vendor/mac-amp."""
    env = env if env is not None else os.environ
    chosen = (env.get(ENV_HOME) or "").strip()
    home = Path(chosen) if chosen else Path(root) / "vendor" / "mac-amp"
    return home if (home / LAUNCHER_RELATIVE).is_file() else None


def parse_launch_link(link: str) -> tuple[str, str]:
    """Return (base_url, access_token) from the link MAC-AMP prints, or raise ValueError."""
    parts = urllib.parse.urlsplit((link or "").strip())
    token = urllib.parse.parse_qs(parts.fragment).get("access_token", [""])[0]
    try:
        port = parts.port
    except ValueError:
        port = None
    if (parts.scheme != "http" or parts.hostname not in LOOPBACK_HOSTS or port is None
            or parts.username or parts.password or not token):
        raise ValueError(
            "Paste the complete local link MAC-AMP prints (http://127.0.0.1:<port>/...#access_token=...).")
    return f"http://{parts.hostname}:{port}{parts.path.rstrip('/')}", token


class MacAmpCredentials:
    """In-memory holder for the MAC-AMP link and OpenAI key. Thread-safe; never serialised."""

    def __init__(self, link: str = "", api_key: str = "", package_dir: Path | str | None = None) -> None:
        self._lock = threading.Lock()
        self._base = ""
        self._token = ""
        self._key = ""
        self.package_dir = Path(package_dir) if package_dir else None
        if link:
            self.set(link=link)
        if api_key:
            self.set(api_key=api_key)

    @classmethod
    def from_env(cls, env: Mapping[str, str] | None = None) -> "MacAmpCredentials":
        env = env if env is not None else os.environ
        creds = cls(package_dir=(env.get(ENV_DIR) or "").strip() or None)
        link = (env.get(ENV_LINK) or "").strip()
        if link:
            try:
                creds.set(link=link)
            except ValueError:
                pass  # status() reports the link as not set; the user can paste it again
        creds.set(api_key=(env.get(ENV_KEY) or "").strip())
        return creds

    def set(self, *, link: str | None = None, api_key: str | None = None) -> None:
        """``None`` keeps the current value; an empty string clears it; a bad link raises ValueError."""
        parsed = parse_launch_link(link) if link else None
        with self._lock:
            if link is not None:
                self._base, self._token = parsed if parsed else ("", "")
            if api_key is not None:
                value = api_key.strip()
                if value and (len(value) > 400 or any(c.isspace() for c in value)):
                    raise ValueError("That does not look like an API key.")
                self._key = value

    def clear(self) -> None:
        with self._lock:
            self._base = self._token = self._key = ""

    def connection(self) -> tuple[str, str] | None:
        with self._lock:
            return (self._base, self._token) if self._base and self._token else None

    def api_key(self) -> str:
        with self._lock:
            return self._key

    def status(self) -> dict[str, bool]:
        with self._lock:
            return {"link_set": bool(self._base and self._token), "key_set": bool(self._key)}

    def scrub(self, text: str) -> str:
        """Remove the token and key from any text that might be shown or stored."""
        with self._lock:
            secrets = [s for s in (self._token, self._key) if s]
        for secret in secrets:
            text = text.replace(secret, "[hidden]")
        return text

    def __repr__(self) -> str:  # never show secrets
        return f"MacAmpCredentials({self.status()})"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args: Any, **kwargs: Any) -> None:
        return None


class MacAmpClient:
    def __init__(self, credentials: MacAmpCredentials) -> None:
        self._credentials = credentials
        self._opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), _NoRedirect())

    def call(self, method: str, path: str, body: Mapping[str, Any] | None = None,
             timeout: float = 30.0) -> dict[str, Any]:
        conn = self._credentials.connection()
        if conn is None:
            raise MacAmpServiceError("The MAC-AMP link has not been set.")
        base, token = conn
        headers = {"Authorization": f"Bearer {token}", "X-MAC-AMP": "1"}
        data = None
        if body is not None:
            data = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(base + path, data=data, headers=headers, method=method)
        try:
            with self._opener.open(request, timeout=timeout) as resp:
                raw = resp.read(32 * 1024 * 1024).decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = ""
            try:
                parsed = json.loads(exc.read(4096).decode("utf-8", errors="replace"))
                detail = str(parsed.get("detail") or parsed.get("error") or "")
            except Exception:
                pass
            raise MacAmpServiceError(self._credentials.scrub(
                f"MAC-AMP returned HTTP {exc.code} for {path}" + (f": {detail[:300]}" if detail else ""))) from None
        except (urllib.error.URLError, http.client.HTTPException, OSError) as exc:
            reason = getattr(exc, "reason", exc)
            raise MacAmpServiceError(self._credentials.scrub(
                f"Could not reach the MAC-AMP service ({type(reason).__name__}). Is it still running?")) from None
        try:
            parsed = json.loads(raw) if raw.strip() else {}
        except ValueError:
            raise MacAmpServiceError(f"MAC-AMP sent an unreadable reply for {path}.") from None
        if not isinstance(parsed, dict):
            raise MacAmpServiceError(f"MAC-AMP sent an unexpected reply for {path}.")
        return parsed
