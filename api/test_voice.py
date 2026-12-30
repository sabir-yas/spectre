"""Voice budgets, against a stand-in for ElevenLabs. No test can reach the real service."""
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from datetime import datetime, timezone
from itertools import count
from time import time

import httpx
import pytest
from fastapi.testclient import TestClient

from api import admin, voice
from api.config import Config, Voice
from api.ledger import Denied, Ledger
from api.main import create_app

ON = Voice(enabled=True, api_key="test-key", public_agent="public", reviewer_agent="reviewer")
NOON = datetime(2027, 3, 10, 12, tzinfo=timezone.utc).timestamp()


class Clock:
    now = NOON

    def __call__(self):
        return self.now


class Provider:
    """Just enough of the documented endpoints."""
    def __init__(self):
        self.number, self.calls, self.fail, self.seen = count(1), {}, False, []

    def __call__(self, request):
        self.seen.append(request)
        assert request.headers["xi-api-key"] == "test-key"
        if self.fail:
            return httpx.Response(500)
        path = request.url.path
        if path.endswith("/conversation/token"):
            name = f"c{next(self.number)}"
            return httpx.Response(200, json={"token": f"token-{name}", "conversation_id": name})
        if path.endswith("/conversations"):
            agent = request.url.params["agent_id"]
            found = [{"conversation_id": k, **v} for k, v in self.calls.items() if v["agent"] == agent]
            return httpx.Response(200, json={"conversations": found, "has_more": False})
        item = self.calls.get(path.rsplit("/", 1)[1])
        if not item:
            return httpx.Response(404)
        return httpx.Response(200, json={"status": item["status"], "metadata": {
            "call_duration_secs": item["call_duration_secs"], "cost": 120}})

    def finished(self, name, seconds, agent="public", status="done"):
        self.calls[name] = {"status": status, "call_duration_secs": seconds, "agent": agent,
                            "start_time_unix_secs": time()}


@pytest.fixture
def ledger(tmp_path):
    return Ledger(tmp_path / "spectre.db", clock=Clock())


def reserve(ledger, cfg=ON, visitor="v", address="a", invite=None):
    return ledger.reserve(cfg, visitor, address, invite)


def done(ledger, call, seconds):
    ledger.settle(call, seconds, None)


def refused(ledger, **kwargs):
    with pytest.raises(Denied) as error:
        reserve(ledger, **kwargs)
    return error.value.reason


def invite(ledger, kind="reviewer", sid="s"):
    return ledger.redeem(ledger.invite(kind, 30), sid)


def test_one_public_session_per_browser_per_day(ledger):
    call, pool, seconds = reserve(ledger)
    assert (pool, seconds) == ("public", 90)
    done(ledger, call, 5)
    assert refused(ledger) == "visitor"
    ledger.clock.now += 86400
    reserve(ledger)


def test_new_cookies_do_not_help_past_the_address_limit(ledger):
    done(ledger, reserve(ledger, visitor="first")[0], 1)
    assert refused(ledger, visitor="new") == "visitor"
    reserve(ledger, visitor="new", address="elsewhere")


def test_public_minutes_per_day_and_per_month(ledger):
    for n in range(3):  # 3 × 90 s; a fourth would pass 5 minutes
        done(ledger, reserve(ledger, visitor=f"v{n}", address=f"a{n}")[0], 90)
    assert refused(ledger, visitor="x", address="x") == "daily"
    for day in range(1, 8):
        ledger.clock.now = NOON + day * 86400
        for n in range(3):
            try:
                done(ledger, reserve(ledger, visitor=f"d{day}{n}", address=f"d{day}{n}")[0], 90)
            except Denied as error:
                assert error.reason == "monthly"
    assert sum(seconds for _, _, seconds, _ in ledger.usage()) == 13 * 90  # 20 minutes holds 13 sessions
    ledger.clock.now = datetime(2027, 4, 1, tzinfo=timezone.utc).timestamp()
    reserve(ledger)


@pytest.mark.parametrize("closed", [{"public_monthly_s": 0}, {"public_daily_s": 0}, {"public_sessions_per_day": 0},
                                    {"public_ip_sessions_per_day": 0}])
def test_a_public_pool_closed_by_configuration_is_by_invitation(ledger, closed):
    cfg = replace(ON, **closed)
    assert refused(ledger, cfg=cfg) == "invitation"
    assert reserve(ledger, cfg, invite=invite(ledger))[1] == "reviewer"


@pytest.mark.parametrize("closed", [{"reviewer_monthly_s": 0}, {"invite_sessions": 0}, {"monthly_s": 0}])
def test_no_invitation_is_offered_when_reviewers_are_closed_too(ledger, closed):
    cfg = replace(ON, public_monthly_s=0, **closed)
    assert refused(ledger, cfg=cfg) == "closed"
    assert refused(ledger, cfg=cfg, invite=invite(ledger)) == "closed"


def test_pools_do_not_borrow_from_each_other(ledger):
    cfg = replace(ON, public_monthly_s=90)
    done(ledger, reserve(ledger, cfg=cfg)[0], 90)
    assert refused(ledger, cfg=cfg, visitor="w", address="b") == "monthly"  # the reviewers' unused minutes stay theirs
    reserve(ledger, cfg=cfg, invite=invite(ledger))
    owner = invite(ledger, "owner", "o")
    for _ in range(3):
        done(ledger, reserve(ledger, invite=owner)[0], 180)
    assert refused(ledger, invite=owner) == "monthly"  # 10 minutes


def test_the_total_binds_even_when_a_pool_has_room(ledger):
    cfg = replace(ON, monthly_s=200)  # room for one reviewer call, until the public one
    done(ledger, reserve(ledger, cfg=cfg)[0], 90)
    assert refused(ledger, cfg=cfg, invite=invite(ledger)) == "monthly"


def test_an_invitation_gives_five_sessions_and_fifteen_minutes(ledger):
    cfg = replace(ON, reviewer_monthly_s=3600, monthly_s=3600)
    mine = invite(ledger)
    for _ in range(5):
        call, pool, seconds = reserve(ledger, cfg=cfg, invite=mine)
        assert (pool, seconds) == ("reviewer", 180)
        done(ledger, call, 10)
    assert refused(ledger, cfg=cfg, invite=mine) == "invite"
    other = invite(ledger, sid="t")
    for _ in range(4):
        done(ledger, reserve(ledger, cfg=cfg, invite=other)[0], 200)
    assert refused(ledger, cfg=cfg, invite=other) == "invite"  # a fifth call would pass 15 minutes


def test_reviewers_share_thirty_minutes(ledger):
    for n in range(10):
        done(ledger, reserve(ledger, invite=invite(ledger, sid=str(n)))[0], 180)
    assert refused(ledger, invite=invite(ledger, sid="late")) == "monthly"


def test_two_calls_at_once_and_no_more(ledger):
    first, _, _ = reserve(ledger, visitor="1", address="1")
    reserve(ledger, visitor="2", address="2")
    assert refused(ledger, visitor="3", address="3") == "busy"
    done(ledger, first, 20)
    reserve(ledger, visitor="3", address="3")
    ledger.clock.now += 90 + 31  # unreported calls stop holding a line once they cannot still be running
    reserve(ledger, visitor="4", address="4", cfg=replace(ON, public_daily_s=3600))


def test_simultaneous_requests_cannot_overspend(ledger):
    cfg = replace(ON, concurrency=100, public_sessions_per_day=100, public_ip_sessions_per_day=100)

    def attempt(n):
        try:
            reserve(ledger, cfg=cfg, visitor=str(n), address=str(n))
            return True
        except Denied:
            return False

    with ThreadPoolExecutor(16) as pool:
        assert sum(pool.map(attempt, range(48))) == 3  # five minutes a day


def test_quotas_survive_a_restart(ledger):
    done(ledger, reserve(ledger)[0], 90)
    ledger.switch(False)
    again = Ledger(ledger.path, clock=ledger.clock)
    assert again.switched_off() and again.secret() == ledger.secret()
    again.switch(True)
    assert refused(again) == "visitor"


def test_invitations_expire_can_be_revoked_and_store_no_token(ledger):
    token = ledger.invite("reviewer", 30, "label")
    assert token.encode() not in ledger.path.read_bytes()
    assert ledger.redeem("wrong" * 8, "s") is None
    assert ledger.redeem(token, "s") and ledger.redeem(token, "t")  # redeeming spends nothing
    assert ledger.invites()[0][5:] == (0, 0)
    number = ledger.invite_of("s").id
    ledger.revoke(number)
    assert ledger.invite_of("s") is None and ledger.redeem(token, "u") is None
    later = ledger.invite("reviewer", 30)
    ledger.redeem(later, "s")
    ledger.clock.now += 31 * 86400
    assert ledger.invite_of("s") is None and ledger.redeem(later, "s") is None


# Through the API


def service(tmp_path, cfg=ON, **settings):
    provider = Provider()
    config = Config(data_dir=tmp_path, voice=cfg, **settings)
    client = voice.ElevenLabs(cfg.api_key, transport=httpx.MockTransport(provider))
    app = create_app(config, client)
    origin = {"origin": config.origins[0]}
    return app, provider, lambda: TestClient(app, headers=origin), config, client


def ready(client):
    info = client.get("/session")
    assert info.status_code == 200
    return info.json()


def test_by_default_voice_is_off_and_nothing_is_contacted(tmp_path):
    _, provider, browser, _, _ = service(tmp_path, cfg=Voice())
    client = browser()
    assert ready(client) == {"role": "public", "voice": {
        "available": False, "enabled": False, "reason": "Live voice is switched off.", "max_seconds": 0, "sessions_left": 0}}
    assert client.post("/voice/sessions").status_code == 409
    assert not provider.seen


def test_a_visitor_is_told_when_voice_is_by_invitation(tmp_path):
    _, provider, browser, _, _ = service(tmp_path, cfg=replace(ON, public_monthly_s=0))
    client = browser()
    assert ready(client)["voice"] == {"available": False, "enabled": True, "max_seconds": 0, "sessions_left": 0,
                                      "reason": "Live voice is currently available by invitation."}
    refusal = client.post("/voice/sessions")
    assert refusal.status_code == 409 and refusal.json()["detail"] == "Live voice is currently available by invitation."
    assert not any(r.url.path.endswith("/token") for r in provider.seen)


def test_a_session_is_reserved_before_a_token_is_fetched(tmp_path):
    app, provider, browser, _, _ = service(tmp_path)
    client = browser()
    assert client.post("/voice/sessions").status_code == 401  # no session cookie yet
    assert ready(client)["voice"] == {"available": True, "enabled": True, "reason": "", "max_seconds": 90, "sessions_left": 1}
    grant = client.post("/voice/sessions").json()
    assert grant["token"] == "token-c1" and grant["max_seconds"] == 90
    assert provider.seen[-1].url.params["agent_id"] == "public"
    assert "test-key" not in str(grant)
    assert ready(client)["voice"]["available"] is False
    assert client.post("/voice/sessions").status_code == 409 and sum(r.url.path.endswith("/token") for r in provider.seen) == 1


def test_a_failed_token_request_costs_nothing(tmp_path):
    app, provider, browser, _, _ = service(tmp_path)
    client = browser()
    ready(client)
    provider.fail = True
    assert client.post("/voice/sessions").status_code == 502
    provider.fail = False
    assert client.post("/voice/sessions").status_code == 201
    assert app.state.ledger.usage()[0][1] == 1


def test_no_database_means_no_voice(tmp_path, monkeypatch):
    app, provider, browser, _, _ = service(tmp_path)
    client = TestClient(app, headers={"origin": "http://localhost:3000"}, raise_server_exceptions=False)
    ready(client)

    def broken(*_):
        raise OSError("disk")

    monkeypatch.setattr(app.state.ledger, "_tx", broken)
    assert client.post("/voice/sessions").status_code == 500
    assert sum(r.url.path.endswith("/token") for r in provider.seen) == 0


def test_an_invitation_link_opens_reviewer_access(tmp_path):
    app, provider, browser, _, _ = service(tmp_path)
    token = app.state.ledger.invite("reviewer", 30)
    client = browser()
    ready(client)
    before = client.cookies["spectre_sid"]
    opened = client.post("/invite", json={"token": token}).json()
    assert opened["role"] == "reviewer" and opened["voice"]["max_seconds"] == 180
    assert client.cookies["spectre_sid"] != before
    assert client.post("/voice/sessions").status_code == 201
    assert provider.seen[-1].url.params["agent_id"] == "reviewer"
    assert browser().post("/invite", json={"token": "y" * 43}).status_code == 404


def test_the_browser_cannot_end_its_way_to_more_time(tmp_path):
    app, provider, browser, _, _ = service(tmp_path)
    client, stranger = browser(), browser()
    ready(client), ready(stranger)
    grant = client.post("/voice/sessions").json()
    assert stranger.post(f"/voice/sessions/{grant['id']}/end").status_code == 404
    assert client.post(f"/voice/sessions/{grant['id']}/end").status_code == 204  # provider knows nothing yet
    assert app.state.ledger.usage()[0][2] == 90
    provider.finished("c1", 25)
    client.post(f"/voice/sessions/{grant['id']}/end")
    assert app.state.ledger.usage()[0][1:] == (1, 25, 120)


def test_reconciliation_counts_strangers_and_stops_on_an_overrun(tmp_path):
    app, provider, browser, config, client = service(tmp_path)
    ledger = app.state.ledger
    visitor = browser()
    ready(visitor)
    visitor.post("/voice/sessions")
    provider.finished("reused-token", 80)
    provider.finished("elsewhere", 40, agent="reviewer")
    provider.finished("still-going", 40, status="in-progress")
    voice.reconcile(config, ledger, client)
    assert "did not issue" in ledger.switched_off()
    ledger.switch(True)
    voice.reconcile(config, ledger, client)  # counted once, and already seen does not switch off again
    assert {pool: seconds for pool, _, seconds, _ in ledger.usage()} == {"public": 90, "external": 120}
    assert not ledger.switched_off()
    provider.finished("c1", 600)
    voice.reconcile(config, ledger, client)
    assert "exceeded" in ledger.switched_off()
    assert ready(browser())["voice"]["reason"] == "Live voice is switched off."


def test_voice_is_refused_while_usage_cannot_be_read(tmp_path):
    _, provider, browser, _, _ = service(tmp_path)
    provider.fail = True
    client = browser()
    assert ready(client)["voice"] == {"available": False, "enabled": True, "reason": voice.UNCHECKED,
                                      "max_seconds": 0, "sessions_left": 0}
    assert client.post("/voice/sessions").status_code == 503
    assert not any(r.url.path.endswith("/token") for r in provider.seen)


def test_a_stale_reading_stops_new_calls(tmp_path):
    ledger = Ledger(tmp_path / "spectre.db")
    provider, clock = Provider(), Clock()
    reconciler = voice.Reconciler(Config(voice=ON), ledger,
                                  voice.ElevenLabs("test-key", httpx.MockTransport(provider)), clock=clock)
    assert reconciler.healthy()
    provider.fail = True
    clock.now += 500
    assert reconciler.healthy()  # recent enough
    clock.now += 200
    assert not reconciler.healthy()


def test_a_record_without_a_duration_does_not_stop_the_others(tmp_path):
    app, provider, browser, config, client = service(tmp_path)
    for name in ("one", "two"):
        visitor = TestClient(app, headers={"origin": config.origins[0]}, client=(name, 1))
        ready(visitor)
        assert visitor.post("/voice/sessions").status_code == 201
    provider.finished("c1", None)
    provider.finished("c2", 12)
    voice.reconcile(config, app.state.ledger, client)
    assert app.state.ledger.usage()[0][1:3] == (2, 90 + 12)


def test_a_call_that_carries_on_after_being_counted_is_counted_again(tmp_path):
    app, provider, browser, config, client = service(tmp_path)
    visitor = browser()
    ready(visitor)
    visitor.post("/voice/sessions")
    provider.finished("c1", 5)
    voice.reconcile(config, app.state.ledger, client)
    provider.finished("c1", 3000)
    voice.reconcile(config, app.state.ledger, client)
    assert app.state.ledger.usage()[0][2] == 3000 and app.state.ledger.switched_off()


def test_a_token_without_a_conversation_is_not_handed_out(tmp_path):
    provider = Provider()

    def nameless(request):
        if request.url.path.endswith("/token"):
            return httpx.Response(200, json={"token": "t"})
        return provider(request)

    config = Config(data_dir=tmp_path, voice=ON)
    app = create_app(config, voice.ElevenLabs("test-key", httpx.MockTransport(nameless)))
    visitor = TestClient(app, headers={"origin": config.origins[0]})
    ready(visitor)
    assert visitor.post("/voice/sessions").status_code == 502
    assert app.state.ledger.usage() == []


def test_a_stranger_with_no_start_time_still_switches_voice_off(tmp_path):
    app, provider, _, config, client = service(tmp_path)
    provider.calls["x"] = {"status": "done", "call_duration_secs": 80, "agent": "public",
                           "start_time_unix_secs": None}
    voice.reconcile(config, app.state.ledger, client)
    assert app.state.ledger.switched_off()


def test_a_record_of_nothing_spoken_does_not_switch_voice_off(tmp_path):
    app, provider, _, config, client = service(tmp_path)
    provider.finished("x", 0, status="failed")
    voice.reconcile(config, app.state.ledger, client)
    assert not app.state.ledger.switched_off()


@pytest.mark.parametrize("age", [0, 3 * 86400])  # still being looked up, and given up on
def test_a_listed_overrun_counts_even_while_the_call_is_open(tmp_path, age):
    clock = Clock()
    clock.now = time() - age  # so that "later" is now, and this month
    ledger, provider = Ledger(tmp_path / "spectre.db", clock=clock), Provider()

    def lookups_fail(request):
        if request.url.path.endswith("/conversations/c1"):
            return httpx.Response(404)
        return provider(request)

    call, _, _ = reserve(ledger)
    ledger.attach(call, "c1")
    clock.now += age
    provider.finished("c1", 3000)
    voice.reconcile(Config(voice=ON), ledger, voice.ElevenLabs("test-key", httpx.MockTransport(lookups_fail)))
    assert ledger.switched_off() and ledger.usage()[0][2] == 3000


def test_revoking_while_usage_is_being_checked_takes_effect(tmp_path):
    app, provider, browser, _, _ = service(tmp_path)
    ledger = app.state.ledger
    client = browser()
    client.post("/invite", json={"token": ledger.invite("reviewer", 30)})
    seen = []

    def healthy():
        ledger.revoke(1)
        seen.append(True)
        return True

    app.state.reconciler.healthy = healthy
    assert client.post("/voice/sessions").status_code == 201 and seen
    assert provider.seen[-1].url.params["agent_id"] == "public"


def test_the_admin_command_invites_and_switches_off(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("SPECTRE_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("SPECTRE_ORIGIN", "https://spectre.example")
    admin.main(["invite", "--label", "Acme"])
    link = capsys.readouterr().out.split()[0]
    assert link.startswith("https://spectre.example/invite#")
    ledger = Ledger(tmp_path / "spectre.db")
    assert ledger.redeem(link.split("#")[1], "s")
    admin.main(["list"])
    assert "Acme" in capsys.readouterr().out
    admin.main(["voice", "off"])
    assert ledger.switched_off() == "manual"
    admin.main(["revoke", "1"])
    assert ledger.invite_of("s") is None
