"""Who may do what. Every check here is one the browser cannot talk its way past."""
import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from api.config import Config, Voice
from api.main import create_app
from api.security import COOKIE
from api.store import Busy, Store, UnknownRun

SITE = "https://spectre.example"
# The test client would otherwise connect to ws://testserver and send no cookie at all.
SOCKET = "wss://spectre.example"


def production(tmp_path, **settings):
    app = create_app(Config(production=True, origins=(SITE,), data_dir=tmp_path, **settings))
    return app, lambda **headers: TestClient(app, base_url=SITE, headers={"origin": SITE, **headers})


def test_a_run_answers_only_to_the_browser_that_started_it(tmp_path):
    _, browser = production(tmp_path)
    mine, theirs = browser(), browser()
    run = mine.post("/runs").json()
    url = f"/runs/{run['id']}"
    proposal = {"proposal_id": mine.post(url + "/propose").json()["proposal_id"]}
    theirs.post("/runs")  # a valid session of their own makes no difference
    for response in (theirs.get(url), theirs.get(url + "/events"), theirs.post(url + "/propose"),
                     theirs.post(url + "/approve", json=proposal), theirs.post(url + "/cancel", json=proposal),
                     theirs.post(url + "/pause"), theirs.post(url + "/resume"),
                     browser().post(url + "/approve", json=proposal)):
        assert response.status_code == 404
    with pytest.raises(WebSocketDisconnect) as error:
        with theirs.websocket_connect(SOCKET + url + "/stream", headers={"origin": SITE}) as socket:
            socket.receive_json()
    assert error.value.code == 4404
    with mine.websocket_connect(SOCKET + url + "/stream", headers={"origin": SITE}) as socket:
        assert socket.receive_json()["kind"] == "snapshot"  # so the refusal above was about who asked
    assert mine.get(url).json()["phase"] == "pending"
    assert mine.post(url + "/approve", json=proposal).status_code == 200


def test_a_forged_or_altered_cookie_is_nobody(tmp_path):
    _, browser = production(tmp_path)
    mine = browser()
    url = f"/runs/{mine.post('/runs').json()['id']}"
    sid = mine.cookies[COOKIE].partition(".")[0]
    for forged in (sid, f"{sid}.0", f"{sid}.é", "x.y"):
        other = browser()
        other.cookies.set(COOKIE, forged.encode("ascii", "ignore").decode())
        assert other.get(url).status_code == 404


def test_the_cookie_is_locked_down(tmp_path):
    _, browser = production(tmp_path)
    header = browser().post("/runs").headers["set-cookie"].lower()
    assert all(part in header for part in ("httponly", "secure", "samesite=strict", "path=/"))


@pytest.mark.parametrize("headers", [{"origin": "https://evil.example"}, {"origin": "null"}, {}])
def test_cross_site_and_unmarked_writes_are_refused(tmp_path, headers):
    app, _ = production(tmp_path)
    client = TestClient(app, base_url=SITE)
    assert client.post("/runs", headers=headers).status_code == 403
    assert client.post("/invite", json={"token": "x" * 30}, headers=headers).status_code == 403
    assert client.post("/voice/sessions", headers=headers).status_code == 403


def test_production_hides_the_api_description_and_local_origins(tmp_path):
    _, browser = production(tmp_path)
    client = browser()
    assert [client.get(path).status_code for path in ("/docs", "/redoc", "/openapi.json")] == [404] * 3
    preflight = client.options("/runs", headers={"origin": "http://localhost:3000",
                                                 "access-control-request-method": "POST"})
    assert "access-control-allow-origin" not in preflight.headers
    assert client.post("/runs/x/advance").status_code == 404


@pytest.mark.parametrize("env, message", [
    ({"SPECTRE_EVAL": "1"}, "must be off"),
    ({"SPECTRE_MANUAL_CLOCK": "1"}, "must be off"),
    ({"SPECTRE_ORIGIN": "http://spectre.example"}, "https"),
    ({"SPECTRE_ORIGIN": "*"}, "https"),
    ({"SPECTRE_VOICE_ENABLED": "true"}, "ELEVENLABS_API_KEY"),
])
def test_production_refuses_unsafe_settings(env, message):
    with pytest.raises(ValueError, match=message):
        Config.from_env({"SPECTRE_ENV": "production", "SPECTRE_ORIGIN": SITE, **env})


def test_defaults_spend_nothing():
    config = Config.from_env({})
    assert not config.voice.enabled and not config.evaluation and config.max_runs == 50
    assert config.voice == Voice()


def test_creating_runs_is_rate_limited(tmp_path):
    _, browser = production(tmp_path, rate_limits=True)
    client = browser()
    codes = [client.post("/runs").status_code for _ in range(12)]
    assert codes[:10] == [201] * 10 and set(codes[10:]) == {429}


def test_health(tmp_path):
    _, browser = production(tmp_path)
    assert browser().get("/healthz").json() == {"ok": True}


class Clock:
    now = 0.0

    def __call__(self):
        return self.now


def test_idle_runs_expire_and_watched_ones_do_not():
    clock = Clock()
    store = Store(idle_s=600, max_s=1800, clock=clock)
    watched, idle = store.create(), store.create()
    with store.watch(watched.id):
        clock.now = 601
        store.tick()
        with pytest.raises(UnknownRun):
            store.snapshot(idle.id)
        store.snapshot(watched.id)
        clock.now = 1801  # even a watched run ends
        store.tick()
        with pytest.raises(UnknownRun):
            store.snapshot(watched.id)
    assert len(store) == 0


def test_a_full_house_keeps_the_people_still_using_it():
    clock = Clock()
    store = Store(max_runs=2, evict_after_s=30, clock=clock)
    first, second = store.create(), store.create()
    with pytest.raises(Busy):  # both were just used
        store.create()
    with store.watch(first.id), store.watch(second.id):
        clock.now = 100
        with pytest.raises(Busy):
            store.create()
    clock.now = 200
    store.create()  # now one has been left behind
    assert len(store) == 2


def test_one_visitor_or_address_cannot_take_every_slot():
    store = Store(max_runs=10, per_owner=2, per_address=3)
    mine = [store.create(owner="a", address="x").id for _ in range(5)]
    assert len(store) == 2
    store.require(mine[-1], "a")  # restarting always works
    with pytest.raises(UnknownRun):
        store.require(mine[0], "a")
    ids = [store.create(owner=name, address="y").id for name in "bcd"]
    for key in ids:
        store.command(key, "pause")
    with store.watch(ids[0]), store.watch(ids[1]), store.watch(ids[2]):
        with pytest.raises(Busy):
            store.create(owner="e", address="y")


def test_a_neighbour_cannot_evict_a_run_that_has_only_just_dropped_its_stream():
    clock = Clock()
    store = Store(max_runs=10, per_address=1, clock=clock)
    mine = store.create(owner="a", address="office")
    with pytest.raises(Busy):
        store.create(owner="b", address="office")
    store.require(mine.id, "a")
    clock.now = 31
    store.create(owner="b", address="office")


def test_your_own_watched_run_makes_way_when_the_house_is_full():
    store = Store(max_runs=2, per_owner=2)
    mine, theirs = store.create(owner="a"), store.create(owner="b")
    with store.watch(mine.id), store.watch(theirs.id):
        new = store.create(owner="a")
    store.require(new.id, "a")
    store.require(theirs.id, "b")
    with pytest.raises(UnknownRun):
        store.require(mine.id, "a")


def test_reconnecting_in_a_loop_is_rate_limited(tmp_path):
    _, browser = production(tmp_path, rate_limits=True)
    client = browser()
    url = f"{SOCKET}/runs/{client.post('/runs').json()['id']}/stream"
    for _ in range(60):
        with client.websocket_connect(url, headers={"origin": SITE}) as socket:
            socket.receive_json()
    with pytest.raises(WebSocketDisconnect) as error:
        with client.websocket_connect(url, headers={"origin": SITE}) as socket:
            socket.receive_json()
    assert error.value.code == 1013


def test_a_cloned_run_is_the_run_that_would_have_been_simulated():
    from api.sim import engine
    from api.sim.run import Simulation
    store = Store()
    for incident in (1, 2):
        made = store.create(incident)
        fresh = Simulation(made.id, store.seed, store.speed, incident)
        fresh.advance(engine.HISTORY_TICKS)
        assert made == fresh.state
        assert store.advance(made.id, 30) == (fresh.advance(30) and fresh.state)
