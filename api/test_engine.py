import json

import pytest

from api.sim import engine
from api.sim.fold import apply
from api.sim.run import RETAINED_EVENTS, Simulation, replay

HISTORY = engine.HISTORY_TICKS


def started(seed=engine.DEFAULT_SEED):
    simulation = Simulation("run", seed, 5)
    simulation.advance(HISTORY)
    return simulation


def payments(sample):
    return sample.services["payments"]


def dump(events):
    return [json.loads(e.model_dump_json()) for e in events]


def remediate(simulation):
    simulation.command("propose", "p1")
    simulation.command("approve", "p1")


def test_same_seed_same_events():
    assert dump(started().log) == dump(started().log)
    assert dump(started(1).log) != dump(started(2).log)


@pytest.mark.parametrize("seed", range(25))
def test_47_percent_fixture_is_stable(seed):
    simulation = started(seed)
    for _ in range(100):
        simulation.advance()
        assert simulation.state.errors == 47


def test_incident_is_causal():
    history = started().state.history
    before, after = history[0], history[-1]
    assert (before.pool_size, after.pool_size) == (40, 4)
    assert before.pool_waiting == 0 < after.pool_waiting
    assert payments(before).error_pct == 0
    assert payments(after).p95_ms > 500 > 100 > payments(before).p95_ms
    assert after.services["checkout"].error_pct == payments(after).error_pct
    assert 0 < after.services["api-gateway"].error_pct < payments(after).error_pct
    assert after.services["database"].status == "healthy"
    steps = sorted({payments(s).error_pct // 10 for s in history})
    assert len(steps) >= 5  # degrades replica by replica, not in one jump
    for sample in history:  # no failures unless the pool is saturated
        assert (payments(sample).error_pct > 0) <= (sample.pool_waiting > 0)


def test_health_progression_and_gradual_recovery():
    simulation = started()
    seen = [e.payload.health for e in simulation.log if e.type == "run.changed"]
    assert seen[-1] == "critical" and "degraded" in seen
    remediate(simulation)
    assert (simulation.state.phase, simulation.state.errors) == ("recovering", 47)
    errors, pools = [], []
    while simulation.state.phase == "recovering":
        simulation.advance()
        errors.append(simulation.state.errors)
        pools.append(simulation.state.history[-1].pool_size)
        assert len(errors) < 200
    assert all(b <= a + 1 for a, b in zip(errors, errors[1:]))  # down, give or take jitter
    assert len(set(errors)) >= 4
    assert pools == sorted(pools) and pools[-1] == 40
    assert errors.index(0) < len(errors) - 1  # must stay clean before "recovered"
    assert simulation.state.health == "recovered" and simulation.state.version == "2.3.1"
    assert simulation.state.events[-1].text.endswith("checks passed")


def test_refused_commands_leave_no_trace():
    simulation = started()
    seq = simulation.state.seq
    for name, proposal in [("approve", None), ("cancel", "x"), ("nope", None)]:
        with pytest.raises(engine.Refused):
            simulation.command(name, proposal)
    assert (simulation.state.seq, simulation.commands) == (seq, [])


def test_replay_has_no_divergence():
    live = started(3)
    live.command("propose", "a")
    live.advance(5)
    live.command("cancel", "a")
    live.command("pause")
    live.command("resume")
    live.command("propose", "b", "scripted")
    live.command("approve", "b")
    live.advance(80)
    rebuilt = replay("run", 3, 5, live.commands, live.sim.tick)
    assert rebuilt.state == live.state
    assert dump(rebuilt.log) == dump(live.log)


def test_snapshot_plus_retained_events_equals_live_state():
    live = started()
    snapshot = live.state.model_copy(deep=True)
    remediate(live)
    live.advance(100)
    for event in live.since(snapshot.seq):
        apply(snapshot, event)
    assert snapshot == live.state


def test_retention_boundary():
    live = started()
    live.advance(RETAINED_EVENTS)
    oldest = live.log[0].seq
    assert len(live.log) == RETAINED_EVENTS
    assert live.since(oldest - 1)[0].seq == oldest
    assert live.since(oldest - 2) is None
    assert live.since(live.state.seq) == []
    assert live.since(live.state.seq + 1) is None


def test_fold_rejects_gaps_and_duplicates():
    live = started()
    with pytest.raises(ValueError):
        apply(live.state, live.log[-1])


@pytest.mark.parametrize("origin", ["voice", "scripted", "system"])
def test_only_a_person_can_approve_or_cancel(origin):
    simulation = started()
    simulation.command("propose", "p1", origin if origin != "system" else "voice")
    seq = simulation.state.seq
    for name in ("approve", "cancel"):
        with pytest.raises(engine.Refused):
            simulation.command(name, "p1", origin)
    assert (simulation.state.seq, simulation.state.phase) == (seq, "pending")


def test_origin_is_recorded_on_events_and_timeline():
    simulation = started()
    events = simulation.command("propose", "p1", "voice")
    assert {e.origin for e in events} == {"voice"}
    simulation.command("approve", "p1")
    assert [(e.kind, e.origin) for e in simulation.state.events] == [
        ("deploy", "system"), ("alert", "system"), ("request", "voice"), ("approve", "manual")]
    assert {e.origin for e in simulation.advance(3)} == {"system"}


def test_recovery_report_is_measured_and_survives_history_rolling_off():
    simulation = started()
    assert simulation.state.report is None
    remediate(simulation)
    simulation.advance(600)  # far past the 300 samples a snapshot keeps
    report = simulation.state.report
    assert (report.before.error_pct, report.before.pool_size) == (0, 40)
    assert (round(report.worst.error_pct), report.worst.pool_size) == (47, 4)
    assert report.worst.p95_ms > 500 > report.before.p95_ms
    assert report.failed_requests > 1000
    assert report.recovered_tick == simulation.state.events[-1].tick
