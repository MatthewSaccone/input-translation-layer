"""MAC-AMP launcher tests. The 'launcher' is a small Python script that prints what MAC-AMP's real
launcher prints, so these prove link capture, redaction and state handling, not WSL itself."""
import sys
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace

from core.macamp_launcher import MacAmpLauncher, redact
from core.macamp_service import MacAmpCredentials, resolve_home

TOKEN = "tok-" + "z" * 30
LINK = f"http://127.0.0.1:8123/?x=1#access_token={TOKEN}"


def script(body):
    return [sys.executable, "-u", "-c", body]


def wait_for(predicate, seconds=10.0):
    end = time.time() + seconds
    while time.time() < end:
        if predicate():
            return True
        time.sleep(0.02)
    return False


class LauncherTests(unittest.TestCase):
    def launcher(self, body, **kw):
        creds = MacAmpCredentials()
        launcher = MacAmpLauncher(None, creds, command=script(body), **kw)
        self.addCleanup(lambda: launcher.stop() if launcher.state()["state"] != "stopped" else None)
        return launcher, creds

    def test_link_is_captured_from_output_and_never_reported(self):
        launcher, creds = self.launcher(
            f"import time;print('Starting');print('Ready. Ctrl-click:');print('{LINK}');time.sleep(30)",
            stop_command=[sys.executable, "-c", "print('stopped')"])
        self.assertEqual(launcher.start()["state"], "starting")
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "running"))
        self.assertEqual(creds.connection(), ("http://127.0.0.1:8123", TOKEN))
        self.assertNotIn(TOKEN, str(launcher.state()))
        self.assertNotIn(TOKEN, str(list(launcher._tail)))

    def test_reused_service_exits_zero_but_stays_running(self):
        launcher, creds = self.launcher(f"print('{LINK}')")
        launcher.start()
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "running"))
        time.sleep(0.3)
        self.assertEqual(launcher.state()["state"], "running")
        self.assertTrue(creds.status()["link_set"])

    def test_exit_before_link_is_a_failure_with_a_redacted_reason(self):
        launcher, creds = self.launcher(
            f"import sys;print('MAC-AMP: WSL / Ubuntu-22.04 is not installed. key sk-abcdefghijklmnop1234 ?access_token={TOKEN}');sys.exit(1)")
        launcher.start()
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "failed"))
        detail = launcher.state()["detail"]
        self.assertIn("not installed", detail)
        for secret in (TOKEN, "sk-abcdefghijklmnop1234"):
            self.assertNotIn(secret, detail)
        self.assertFalse(creds.status()["link_set"])

    def test_startup_timeout_kills_the_launcher_and_fails(self):
        launcher, _ = self.launcher("import time;print('loading');time.sleep(60)", startup_timeout=0.5)
        launcher.start()
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "failed", 5))
        self.assertIn("did not become ready", launcher.state()["detail"])
        self.assertTrue(wait_for(lambda: launcher._proc is None or launcher._proc.poll() is not None))

    def test_launcher_losing_its_service_clears_the_link(self):
        launcher, creds = self.launcher(f"import time;print('{LINK}');time.sleep(0.3);raise SystemExit(2)")
        launcher.start()
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "stopped"))
        self.assertFalse(creds.status()["link_set"])

    def test_stop_runs_the_stop_command_and_forgets_the_link(self):
        calls = []
        launcher, creds = self.launcher(f"import time;print('{LINK}');time.sleep(30)")
        launcher._run = lambda cmd, **kw: calls.append(cmd) or SimpleNamespace(returncode=0, stdout="stopped\n", stderr="")
        launcher.start()
        self.assertTrue(wait_for(lambda: launcher.state()["state"] == "running"))
        self.assertEqual(launcher.stop(), "MAC-AMP stopped.")
        self.assertEqual(launcher.state()["state"], "stopped")
        self.assertFalse(creds.status()["link_set"])
        self.assertEqual(len(calls), 1)
        self.assertIn("wsl.exe", calls[0][0])

    def test_secrets_are_not_inherited_by_the_launcher(self):
        out = Path(tempfile.mkdtemp()) / "env.txt"
        env = {"PATH": "/usr/bin", "OPENAI_API_KEY": "sk-should-not-pass-123456", "MY_TOKEN": "t", "KEEP": "yes"}
        launcher, _ = self.launcher(
            f"import os;open({str(out)!r},'w').write(','.join(sorted(k for k in os.environ if k in ('OPENAI_API_KEY','MY_TOKEN','KEEP'))))",
            env=env)
        launcher.start()
        self.assertTrue(wait_for(out.exists))
        self.assertTrue(wait_for(lambda: out.read_text() != ""))
        self.assertEqual(out.read_text(), "KEEP")

    def test_not_available_without_the_bundle_and_start_says_so(self):
        launcher = MacAmpLauncher(Path(tempfile.mkdtemp()), MacAmpCredentials())
        self.assertFalse(launcher.available)
        with self.assertRaises(RuntimeError):
            launcher.start()

    def test_resolve_home_prefers_env_then_vendor_folder(self):
        root = Path(tempfile.mkdtemp())
        self.assertIsNone(resolve_home(root, {}))
        (root / "vendor/mac-amp/deployment/windows").mkdir(parents=True)
        (root / "vendor/mac-amp/deployment/windows/launcher.ps1").write_text("x")
        self.assertEqual(resolve_home(root, {}), root / "vendor/mac-amp")
        self.assertIsNone(resolve_home(root, {"HULAB_MACAMP_HOME": str(root / "nowhere")}))

    def test_redact_hides_links_tokens_and_keys(self):
        text = redact(f"open {LINK} or ?access_token={TOKEN} key sk-abcdefghijklmnop1234")
        for secret in (TOKEN, "sk-abcdefghijklmnop1234", "127.0.0.1:8123"):
            self.assertNotIn(secret, text)


if __name__ == "__main__":
    unittest.main()
