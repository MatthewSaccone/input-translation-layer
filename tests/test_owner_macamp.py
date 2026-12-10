"""HTTP-level owner workbench tests for MAC-AMP chat gating and connection routes."""
from __future__ import annotations

import time

import pytest
from fastapi.testclient import TestClient

import owner_workbench as owner
from core.macamp_service import MacAmpCredentials
from core.native_execution import MacAmpAdapter, NativeExecutionBridge, NativeSettings
from llm.interpreter import ExtractedIntent, MacAmpSettings
from owner_research import ResearchRuntime
from tests.test_macamp_connector import FakeMacAmp, KEY, TOKEN

ORIGIN = "http://127.0.0.1:4174"
HEADERS = {"Origin": ORIGIN}
PASSWORD = "research-test-password-1"
BASE = "/api/hulab/owner-chats"
CID = "chat-macamp-a1"
MAC_AGENT = {"agent_id": "resource-mac-amp-peptides", "agent_name": "MAC-AMP Agent"}


class FakeMacProvider:
    mode = "offline_fixture"

    def __init__(self, result: ExtractedIntent | None = None) -> None:
        self.result = result

    def extract(self, prompt: str, specs: dict) -> ExtractedIntent:
        return self.result or ExtractedIntent(
            algorithm_id="mac_amp",
            operation="peptide_generation",
            target_organism="E. coli",
            n_samples=None,
            save_to_xyz=None,
            conditioning=None,
            qed_direction=None,
            sas_direction=None,
            affinity_direction=None,
            mac_amp_settings=MacAmpSettings(num_samples=2, max_length=40),
        )


@pytest.fixture
def fake_mac():
    srv = FakeMacAmp()
    try:
        yield srv
    finally:
        srv.close()


@pytest.fixture
def env(tmp_path):
    state = tmp_path / "state.sqlite3"
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("fixture")
    owner.provision(state, "owner@example.invalid", "Owner", PASSWORD)
    return tmp_path, state, dist


def build(env, *, enabled: bool = True, provider: FakeMacProvider | None = None):
    tmp, state, dist = env
    creds = MacAmpCredentials()
    settings = NativeSettings(
        runs_dir=tmp / "runs",
        db_path=tmp / "native.sqlite3",
        mac_config=creds,
        mac_timeout_seconds=3600.0,
        lock_path=tmp / "runs" / ".lock",
    )
    adapter = MacAmpAdapter(settings, poll_interval=0.0, sleep=lambda s: None)
    bridge = NativeExecutionBridge(settings, adapters={"mac_amp": adapter})
    runtime = ResearchRuntime(
        bridge,
        provider or FakeMacProvider(),
        lambda: owner.connect(state),
        macamp_enabled=enabled,
    )
    return runtime, owner.make_app(state, dist, tmp, runtime=runtime)


def login(client: TestClient) -> None:
    r = client.post(
        "/api/auth/sign-in/email",
        headers=HEADERS,
        json={"email": "owner@example.invalid", "password": PASSWORD},
    )
    assert r.status_code == 200


def draft(client: TestClient, cid: str = CID) -> dict:
    r = client.put(f"{BASE}/{cid}/agent", headers=HEADERS, json={**MAC_AGENT, "revision": 0})
    assert r.status_code == 200
    return r.json()


def wait_idle(client: TestClient, cid: str = CID, timeout: float = 10.0) -> dict:
    end = time.time() + timeout
    while time.time() < end:
        chat = next(c for c in client.get(BASE).json()["chats"] if c["id"] == cid)
        if not chat.get("runActive"):
            return chat
        time.sleep(0.05)
    raise AssertionError("MAC-AMP run did not finish")


def test_macamp_disabled_when_explicitly_off(env):
    _, app = build(env, enabled=False)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        status = client.get("/api/hulab/owner-status").json()
        assert status["algorithms"]["mac_amp"]["ready"] is False
        assert client.get("/api/hulab/macamp-connection").json() == {"enabled": False}
        draft(client)
        r = client.post(
            f"{BASE}/{CID}/turn",
            headers=HEADERS,
            json={"text": "Generate 2 AMPs for E. coli", "language": "en", "revision": 1, "request_id": "req-00000001"},
        )
        assert r.status_code == 400


def test_macamp_connection_routes_and_end_to_end_turn(env, fake_mac):
    _, app = build(env, enabled=True)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        conn = client.put(
            "/api/hulab/macamp-connection",
            headers=HEADERS,
            json={"link": fake_mac.link, "api_key": KEY},
        )
        assert conn.status_code == 200
        body = conn.json()
        assert body["enabled"] is True and body["ready"] is True
        assert TOKEN not in str(body) and KEY not in str(body)

        draft(client)
        r = client.post(
            f"{BASE}/{CID}/turn",
            headers=HEADERS,
            json={"text": "Generate 2 AMPs for E. coli", "language": "en", "revision": 1, "request_id": "req-00000002"},
        )
        assert r.status_code == 200
        chat = wait_idle(client)
        reply = chat["messages"][-1]["content"]
        assert "MAC-AMP run complete. Output verified." in reply
        assert "KWKLFKKIEKVGQNIRDGIIKAGPAVAVVGQAATFAIRK" in reply
        assert "not verified by the app" in reply  # no package dir configured: the reply must not imply a checkpoint check

        cleared = client.delete("/api/hulab/macamp-connection", headers=HEADERS).json()
        assert cleared["ready"] is False and cleared["link_set"] is False and cleared["key_set"] is False


def test_macamp_disabled_when_explicitly_off(env):
    _, app = build(env, enabled=False)
    with TestClient(app, base_url=ORIGIN) as client:
        login(client)
        status = client.get("/api/hulab/owner-status").json()
        assert status["algorithms"]["mac_amp"]["ready"] is False
        assert client.get("/api/hulab/macamp-connection").json() == {"enabled": False}
        draft(client)
        r = client.post(
            f"{BASE}/{CID}/turn",
            headers=HEADERS,
            json={"text": "Generate 2 AMPs for E. coli", "language": "en", "revision": 1, "request_id": "req-00000001"},
        )
        assert r.status_code == 400
