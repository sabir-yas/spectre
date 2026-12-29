import pytest

from api.sim import engine
from api.sim.run import Simulation, replay


def started(seed=7, incident=2):
    run = Simulation("run", seed, 5, incident)
    run.advance(engine.HISTORY_TICKS)
    return run


def act(run, name, ticks=200):
    run.command(name, "p")
    run.command("approve", "p")
    run.advance(ticks)
    return run


def kinds(run):
    return [e.kind for e in run.state.events]


def now(run):
    return run.state.history[-1]


@pytest.mark.parametrize("seed", range(25))
def test_surge_is_causal_and_looks_like_incident_one(seed):
    run = started(seed)
    before, after = run.state.history[0], now(run)
    assert after.services["api-gateway"].rps > 2.8 * before.services["api-gateway"].rps
    assert after.pool_size == before.pool_size == 40 == after.pool_in_use
    assert before.db_load_pct < 60 < 100 < after.db_load_pct
    assert after.services["database"].status == "critical"
    assert after.services["database"].p95_ms > 400
    assert run.state.health == "critical" and 30 <= run.state.errors <= 40
    assert after.services["payments"].p95_ms > 500
    assert "PoolTimeout after 500ms" in {line.message for line in run.state.logs}
    assert kinds(run) == ["deploy", "alert"]  # the harmless deploy is there to be ruled out


@pytest.mark.parametrize("seed", range(25))
def test_rate_limit_mitigates_but_never_claims_recovery(seed):
    run = started(seed)
    run.command("propose_limit", "p")
    run.command("approve", "p")
    errors = []
    while run.state.phase == "recovering":
        run.advance()
        errors.append(run.state.errors)
        assert len(errors) < 200
    assert len(set(errors)) >= 3  # gradual
    assert (run.state.phase, run.state.health, run.state.errors) == ("mitigated", "mitigated", 0)
    assert 35 < now(run).rejected_pct < 45
    assert run.state.report.rejected_requests > 0
    run.advance(300)
    assert run.state.phase == "mitigated"


@pytest.mark.parametrize("seed", range(10))
def test_rollback_cannot_solve_incident_two(seed):
    run = act(started(seed), "propose")
    assert (run.state.phase, run.state.version) == ("degraded", "2.3.1")
    assert run.state.errors >= 30 and kinds(run)[-1] == "failed"
    with pytest.raises(engine.Refused, match="Nothing to roll back"):
        run.command("propose", "again")
    act(run, "propose_limit")
    assert run.state.phase == "mitigated"


@pytest.mark.parametrize("seed", range(10))
def test_rate_limit_cannot_solve_incident_one(seed):
    run = started(seed, 1)
    run.command("propose_limit", "p")
    run.command("approve", "p")
    run.advance(40)
    assert now(run).rejected_pct > 35 and run.state.errors > 0  # rejecting and still failing
    run.advance(100)
    assert (run.state.phase, now(run).rejected_pct, run.state.errors) == ("degraded", 0, 47)
    assert kinds(run)[-1] == "failed"
    act(run, "propose")
    assert run.state.phase == "recovered"


def test_incident_two_replays_exactly():
    live = act(started(3), "propose", 60)
    live.advance(100)
    act(live, "propose_limit", 90)
    rebuilt = replay("run", 3, 5, live.commands, live.sim.tick, 2)
    assert rebuilt.state == live.state and list(rebuilt.log) == list(live.log)


@pytest.mark.parametrize("origin", ["voice", "scripted"])
def test_an_agent_cannot_approve_a_rate_limit(origin):
    run = started()
    run.command("propose_limit", "p", origin)
    with pytest.raises(engine.Refused):
        run.command("approve", "p", origin)
