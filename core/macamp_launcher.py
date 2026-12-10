"""Starts and stops MAC-AMP's own Windows launcher from the application.

MAC-AMP's launcher (deployment/windows/launcher.ps1) hands off to WSL, starts the service in its
own session and prints the one-time local link. If a healthy service already exists it prints that
link and exits instead, so running it repeatedly never creates duplicates. This module runs it,
reads the link from its output and gives it to the connector. The link is a secret: it is kept in
memory only and redacted from everything this module remembers or reports.
"""
from __future__ import annotations

import collections
import os
import re
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Callable, Mapping, Sequence

from core.macamp_service import LAUNCHER_RELATIVE, MacAmpCredentials

DISTRO = "Ubuntu-22.04"
LINK_RE = re.compile(r"http://(?:127\.0\.0\.1|localhost):\d+/\S*#access_token=[A-Za-z0-9_\-]+")
_SECRET_RE = re.compile(r"(access_token=)[^\s&#]+|sk-[A-Za-z0-9_\-]{12,}")
_SECRET_ENV = re.compile(r"(API_KEY|TOKEN|SECRET|PASSWORD)$|^(OPENAI|ANTHROPIC)", re.I)
# Runs inside WSL as the macamp user: stop the service's process group named in its launch file.
STOP_SCRIPT = (
    "import json,os,pathlib,signal,sys\n"
    "p=pathlib.Path.home()/'.local/share/mac-amp-windows/state/local-auto/launch.json'\n"
    "try:\n    pid=int(json.loads(p.read_text())['pid'])\n"
    "except Exception:\n    sys.exit('No running MAC-AMP service was found.')\n"
    "os.killpg(os.getpgid(pid),signal.SIGTERM)\nprint('stopped')\n"
)


def redact(text: str) -> str:
    text = LINK_RE.sub("[link hidden]", text)
    return _SECRET_RE.sub(lambda m: (m.group(1) or "") + "[hidden]", text)


class MacAmpLauncher:
    def __init__(self, home: Path | None, credentials: MacAmpCredentials, *, command: Sequence[str] | None = None,
                 stop_command: Sequence[str] | None = None, startup_timeout: float = 420.0,
                 popen: Callable[..., Any] = subprocess.Popen, run: Callable[..., Any] = subprocess.run,
                 env: Mapping[str, str] | None = None) -> None:
        self.home = Path(home) if home else None
        self.credentials = credentials
        self._command = list(command) if command else None
        self._stop_command = list(stop_command) if stop_command else None
        self._timeout = startup_timeout
        self._popen, self._run = popen, run
        self._env = dict(env if env is not None else os.environ)
        self._lock = threading.Lock()
        self._state, self._generation = "stopped", 0
        self._proc: Any = None
        self._tail: collections.deque[str] = collections.deque(maxlen=12)

    # -- public ---------------------------------------------------------------------------------
    @property
    def available(self) -> bool:
        return self._command is not None or (self.home is not None and (self.home / LAUNCHER_RELATIVE).is_file())

    def state(self) -> dict[str, Any]:
        with self._lock:
            tail = list(self._tail)
            detail = tail[-1] if tail and self._state in {"starting", "failed"} else ""
            return {"available": self.available, "state": self._state, "detail": detail[:300]}

    def start(self) -> dict[str, Any]:
        if not self.available:
            raise RuntimeError("MAC-AMP is not installed in this project (vendor/mac-amp was not found).")
        with self._lock:
            if self._state == "starting" or (self._state == "running" and self.credentials.status()["link_set"]):
                return {"available": True, "state": self._state, "detail": ""}
            command = self._command or [
                "powershell.exe", "-NoLogo", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
                str(self.home / LAUNCHER_RELATIVE), "-Mode", "Local", "-Action", "Run"]
            env = {k: v for k, v in self._env.items() if not _SECRET_ENV.search(k)}
            kwargs: dict[str, Any] = {"stdout": subprocess.PIPE, "stderr": subprocess.STDOUT, "stdin": subprocess.DEVNULL,
                                      "text": True, "encoding": "utf-8", "errors": "replace", "env": env,
                                      "cwd": str(self.home) if self.home else None}
            if os.name == "nt":
                kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
            self._generation += 1
            generation = self._generation
            self._tail.clear()
            try:
                self._proc = self._popen(command, **kwargs)
            except OSError as exc:
                self._state = "failed"
                self._tail.append(f"Could not start the MAC-AMP launcher ({type(exc).__name__}).")
                return {"available": True, "state": "failed", "detail": self._tail[-1]}
            proc = self._proc
            self._state = "starting"
        threading.Thread(target=self._pump, args=(proc, generation), daemon=True).start()
        threading.Thread(target=self._watchdog, args=(proc, generation), daemon=True).start()
        return {"available": True, "state": "starting", "detail": ""}

    def stop(self) -> str:
        """Stop the launcher and the MAC-AMP service. Returns a short human-readable outcome."""
        with self._lock:
            self._generation += 1
            proc, self._proc = self._proc, None
        self._kill(proc)
        command = self._stop_command or ["wsl.exe", "-d", DISTRO, "-u", "macamp", "-e", "python3", "-c", STOP_SCRIPT]
        try:
            done = self._run(command, capture_output=True, text=True, timeout=60)
            lines = (str(getattr(done, "stdout", "")) + str(getattr(done, "stderr", ""))).strip().splitlines()
            message = "MAC-AMP stopped." if getattr(done, "returncode", 1) == 0 else redact(lines[-1] if lines else "MAC-AMP could not be stopped.")
        except (OSError, subprocess.SubprocessError) as exc:
            message = f"MAC-AMP could not be stopped ({type(exc).__name__})."
        self.credentials.set(link="")
        with self._lock:
            self._state = "stopped"
        return message

    # -- internals ------------------------------------------------------------------------------
    def _remember(self, line: str) -> None:
        clean = redact(" ".join(line.split()))
        if clean:
            with self._lock:
                self._tail.append(clean[:300])

    def _pump(self, proc: Any, generation: int) -> None:
        seen = False
        try:
            for raw in proc.stdout:
                match = LINK_RE.search(raw)
                if match and not seen:
                    try:
                        self.credentials.set(link=match.group(0))
                    except ValueError:
                        pass
                    else:
                        seen = True
                        with self._lock:
                            if generation == self._generation:
                                self._state = "running"
                self._remember(raw)
            code = proc.wait()
        except (OSError, ValueError):
            code = 1
        with self._lock:
            if generation != self._generation:
                return
            if seen and code == 0:
                self._state = "running"  # an existing service was reused; this launcher has nothing left to do
                return
            self._state = "stopped" if seen else "failed"
            if not seen and not self._tail:
                self._tail.append(f"The MAC-AMP launcher exited (code {code}) before printing a link.")
        if seen:
            self.credentials.set(link="")

    def _watchdog(self, proc: Any, generation: int) -> None:
        deadline = time.monotonic() + self._timeout
        while time.monotonic() < deadline:
            time.sleep(0.2)
            with self._lock:
                if generation != self._generation or self._state != "starting":
                    return
        with self._lock:
            if generation != self._generation or self._state != "starting":
                return
            self._generation += 1
            self._state = "failed"
            self._tail.append(f"MAC-AMP did not become ready within {int(self._timeout)} seconds.")
        self._kill(proc)

    @staticmethod
    def _kill(proc: Any) -> None:
        if proc is None or proc.poll() is not None:
            return
        try:
            if os.name == "nt":
                subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, timeout=30)
            else:
                proc.terminate()
            proc.wait(timeout=10)
        except (OSError, subprocess.SubprocessError):
            pass
