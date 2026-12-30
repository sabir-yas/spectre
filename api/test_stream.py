import asyncio

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from api import main
from api.runner import run_clock
from api.sim.run import MAX_TICKS, RETAINED_EVENTS
from api.store import Store, UnknownRun

client = TestClient(main.app)
ORIGIN = {"origin": main.config.origins[0]}


def new_run():
    run = client.post("/runs").json()
    return run["id"], run["seq"]


def connect(key, after):
    return client.websocket_connect(f"/runs/{key}/stream?after={after}", headers=ORIGIN)


def sequences(message):
    return [e["seq"] for e in message["events"]]


def test_snapshot_then_live_events_in_order():
    key, seq = new_run()
    with connect(key, -1) as socket:
        snapshot = socket.receive_json()
        assert snapshot["kind"] == "snapshot" and snapshot["run"]["seq"] == seq
        main.store.advance(key, 1)
        first = socket.receive_json()
        client.post(f"/runs/{key}/propose")
        second = socket.receive_json()
    seen = sequences(first) + sequences(second)
    assert seen == list(range(seq + 1, seq + 1 + len(seen)))
    assert {e["v"] for e in first["events"]} == {2}
    assert {e["run_id"] for e in first["events"]} == {key}


def test_reconnect_recovers_exactly_the_missed_events():
    key, seq = new_run()
    main.store.advance(key, 20)  # happens while disconnected
    latest = main.store.snapshot(key).seq
    with connect(key, seq) as socket:
        missed = socket.receive_json()
    assert sequences(missed) == list(range(seq + 1, latest + 1))


@pytest.mark.parametrize("after", [0, 10**9])
def test_unusable_cursor_gets_a_snapshot(after):
    key, _ = new_run()
    main.store.advance(key, RETAINED_EVENTS)  # pushes seq 1 out of retention
    with connect(key, after) as socket:
        assert socket.receive_json()["kind"] == "snapshot"


def test_heartbeat_continues_while_simulation_is_paused(monkeypatch):
    monkeypatch.setattr(main, "HEARTBEAT_S", 0.05)
    key, _ = new_run()
    paused = client.post(f"/runs/{key}/pause").json()
    assert paused["paused"]
    assert main.store.advance(key, 5).tick == paused["tick"]
    with connect(key, paused["seq"]) as socket:
        beat = socket.receive_json()
        assert beat.pop("sent_at") > 0
        assert beat == {"kind": "heartbeat", "run_id": key, "seq": paused["seq"]}
    assert client.post(f"/runs/{key}/resume").json()["paused"] is False
    assert main.store.advance(key, 1).tick == paused["tick"] + 1


@pytest.mark.parametrize("headers", [{}, {"origin": "http://evil.example"}])
def test_foreign_origin_is_refused(headers):
    key, _ = new_run()
    with pytest.raises(WebSocketDisconnect) as error:
        with client.websocket_connect(f"/runs/{key}/stream", headers=headers) as socket:
            socket.receive_json()
    assert error.value.code == 1008


def test_unknown_run_closes_4404():
    with pytest.raises(WebSocketDisconnect) as error:
        with connect("missing", -1) as socket:
            socket.receive_json()
    assert error.value.code == 4404


def test_socket_cannot_send_commands():
    key, seq = new_run()
    with pytest.raises(WebSocketDisconnect) as error:
        with connect(key, seq) as socket:
            assert socket.receive_json()["kind"] == "heartbeat"  # greeting
            socket.send_json({"action": "approve"})
            socket.receive_json()
    assert error.value.code == 1008
    assert main.store.snapshot(key).seq == seq


def briefly(store):
    async def run():
        task = asyncio.create_task(run_clock(store, interval=0.01))
        await asyncio.sleep(0.1)
        task.cancel()

    asyncio.run(run())


def test_clock_advances_watched_unpaused_runs_only():
    store = Store()
    running, paused, unwatched = store.create(), store.create(), store.create()
    store.command(paused.id, "pause")
    with store.watch(running.id), store.watch(paused.id):
        briefly(store)
    assert store.snapshot(running.id).tick > running.tick
    assert store.snapshot(paused.id).tick == paused.tick
    assert store.snapshot(unwatched.id).tick == unwatched.tick


def test_runs_are_bounded():
    store = Store(max_runs=3, evict_after_s=0)
    first = store.create()
    for _ in range(3):
        store.create()
    with pytest.raises(UnknownRun):
        store.snapshot(first.id)
    last = store.create()
    store.advance(last.id, MAX_TICKS)
    with store.watch(last.id):
        store.tick()
    assert store.snapshot(last.id).paused


def test_advance_endpoint_is_off_by_default():
    key, _ = new_run()
    assert client.post(f"/runs/{key}/advance").status_code == 404


@pytest.mark.parametrize("origin", ["http://localhost:3000", "http://spectre.localhost:3000"])
def test_both_local_dev_origins_are_allowed(origin):
    key, _ = new_run()
    with client.websocket_connect(f"/runs/{key}/stream", headers={"origin": origin}) as socket:
        assert socket.receive_json()["kind"] == "snapshot"
    assert client.get(f"/runs/{key}", headers={"origin": origin}).headers["access-control-allow-origin"] == origin
