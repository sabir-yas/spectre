"""Deterministic pool-exhaustion incident. No clock, network or storage.

Causal chain: a rolling deploy shrinks each payments replica's DB pool -> the pool saturates ->
requests queue -> they hit the 500 ms acquire timeout -> payments fails -> checkout and the gateway
fail. Rollback reverses it replica by replica. The database itself stays healthy throughout.

The only randomness is a small traffic jitter derived from (seed, tick).
"""
from dataclasses import dataclass, field, replace
from random import Random

from .model import LogLine, Origin, Reading, Report, RunFields, Sample, ServiceMetrics, TimelineEntry

TICK_SECONDS = 2
DEFAULT_SEED = 7
HISTORY_TICKS = 240  # 08:57:00 -> 09:05:00
DEPLOY_STEPS = (90, 120, 150, 210)  # one replica each; the last lands at 09:04
ROLLBACK_EVERY = 8  # ticks per replica
STABLE_TICKS = 15  # clean ticks after rollback before calling it recovered

REPLICAS = 4
OLD_POOL, NEW_POOL = 10, 1  # per replica: DB_POOL_SIZE 40 -> 4
HOLD_S = 0.06  # time a request holds a connection
TIMEOUT_S = 0.5
# Chosen so that with all four replicas saturated exactly 47% of charges time out.
PAYMENTS_RPS = (REPLICAS * NEW_POOL / HOLD_S) / 0.53
JITTER = 0.005  # small enough that the 47% fixture always rounds to 47
CHECKOUT_SHARE = 0.63  # of gateway traffic


@dataclass(frozen=True)
class Sim:
    seed: int = DEFAULT_SEED
    tick: int = -1
    updated: int = 0  # replicas running the new version
    queue: float = 0.0
    rollback_at: int | None = None
    clean: int = 0
    before: Reading | None = None  # first sample, taken before the deploy
    worst: Reading | None = None
    failed: float = 0.0
    fields: RunFields = field(default_factory=lambda: RunFields(
        revision=0, phase="degraded", health="healthy", proposal_id=None, version="2.3.1",
        paused=False))


Output = tuple[str, str, object]  # (event type, source, payload)


def _changed(sim: Sim, **changes) -> tuple[Sim, list[Output]]:
    fields = sim.fields.model_copy(update=changes)
    return replace(sim, fields=fields), [("run.changed", "simulator", fields)]


def _note(tick: int, kind: str, text: str, origin: Origin = "system") -> Output:
    source = "simulator" if origin == "system" else "operator"
    return ("timeline.added", source, TimelineEntry(tick=tick, kind=kind, origin=origin, text=text))


def _metrics(rps: float, error: float, p95: float) -> ServiceMetrics:
    status = "critical" if error >= 25 else "degraded" if error >= 1 or p95 >= 250 else "healthy"
    return ServiceMetrics(rps=round(rps, 1), error_pct=round(error, 1), p95_ms=round(p95, 1),
                          status=status)


def step(sim: Sim) -> tuple[Sim, list[Output]]:
    tick = sim.tick + 1
    out: list[Output] = []
    updated = sim.updated

    if sim.rollback_at is None:
        if tick in DEPLOY_STEPS:
            updated += 1
            if updated == 1:
                out.append(_note(tick, "deploy", "payments deployed v2.3.2"))
    elif updated and (tick - sim.rollback_at) % ROLLBACK_EVERY == 0:
        updated -= 1

    rps = PAYMENTS_RPS * (1 + Random(f"{sim.seed}:{tick}").uniform(-JITTER, JITTER))
    bad_share = updated / REPLICAS

    # Updated replicas: a fixed-capacity queue.
    capacity = updated * NEW_POOL / HOLD_S  # requests per second
    arriving = rps * bad_share * TICK_SECONDS
    served = min(sim.queue + arriving, capacity * TICK_SECONDS)
    waiting = sim.queue + arriving - served
    queue = min(waiting, capacity * TIMEOUT_S)  # anything that would wait longer times out
    # A retired replica's queued requests are retried on healthy ones.
    timed_out = waiting - queue if updated else 0.0
    error = 100 * timed_out / (rps * TICK_SECONDS)
    wait_s = queue / capacity if capacity else 0.0

    pool_size = updated * NEW_POOL + (REPLICAS - updated) * OLD_POOL
    in_use = min(updated * NEW_POOL, rps * bad_share * HOLD_S) + rps * (1 - bad_share) * HOLD_S
    p95 = 95 + (1000 * wait_s if bad_share > 0.05 else 0)

    services = {
        "api-gateway": _metrics(rps / CHECKOUT_SHARE, error * CHECKOUT_SHARE, p95 + 45),
        "checkout": _metrics(rps, error, p95 + 30),
        "payments": _metrics(rps, error, p95),
        # Fewer queries reach the database when the pool starves; it never slows down.
        "database": _metrics(rps * (1 - error / 100), 0, 12),
    }
    sample = Sample(tick=tick, pool_size=pool_size, pool_in_use=round(in_use, 1),
                    pool_waiting=round(queue, 1), services=services)
    out.append(("metrics.sampled", "simulator", sample))
    reading = Reading(error_pct=round(error, 1), p95_ms=round(p95, 1), pool_size=pool_size)
    before = sim.before or reading
    worst = sim.worst or reading
    worst = Reading(error_pct=max(worst.error_pct, reading.error_pct),
                    p95_ms=max(worst.p95_ms, reading.p95_ms),
                    pool_size=min(worst.pool_size, pool_size))

    def log(service: str, level: str, message: str) -> None:
        out.append(("log.appended", service,
                    LogLine(tick=tick, service=service, level=level, message=message)))

    if updated != sim.updated:
        log("payments", "info", f"rollout: {REPLICAS - updated}/{REPLICAS} replicas on v2.3.1, "
                                f"pool size {pool_size}")
    if error >= 1:
        log("payments", "error", f"PoolTimeout after {int(TIMEOUT_S * 1000)}ms")
        log("checkout", "error", "POST /charge → 503")
    elif tick % 15 == 0:
        log("checkout", "info", "POST /charge → 200")

    sim = replace(sim, tick=tick, updated=updated, queue=queue, before=before, worst=worst,
                  failed=sim.failed + timed_out)

    changes: dict = {}
    if sim.rollback_at is None:
        health = services["payments"].status
        if updated and sim.fields.version != "2.3.2":
            changes["version"] = "2.3.2"
        if health != sim.fields.health:
            changes["health"] = health
        if tick == DEPLOY_STEPS[-1] + 1:  # the first full tick with every replica starved
            out.append(_note(tick, "alert", f"HTTP 503 rate reached {int(error + 0.5)}%"))
    elif sim.fields.phase == "recovering":
        clean = sim.clean + 1 if updated == 0 and error == 0 and queue == 0 else 0
        sim = replace(sim, clean=clean)
        if clean >= STABLE_TICKS:
            out.append(_note(tick, "recovered", "Sandbox restored v2.3.1 • checks passed"))
            report = Report(before=sim.before, worst=sim.worst,
                            failed_requests=round(sim.failed), recovered_tick=tick)
            changes.update(phase="recovered", health="recovered", version="2.3.1", report=report,
                           revision=sim.fields.revision + 1)

    if changes:
        sim, more = _changed(sim, **changes)
        out += more
    return sim, out


class Refused(Exception):
    """The command does not fit the current state."""


def command(sim: Sim, name: str, proposal_id: str | None = None,
            origin: Origin = "manual") -> tuple[Sim, list[Output]]:
    """propose, approve, cancel, pause or resume. proposal_id is chosen by the caller."""
    if name in ("approve", "cancel") and origin != "manual":
        raise Refused("Only a person can approve or cancel")
    fields = sim.fields
    revision = fields.revision + 1
    if name in ("pause", "resume"):
        return _changed(sim, paused=name == "pause")
    if name == "propose":
        if fields.phase != "degraded":
            raise Refused("Invalid transition")
        sim, out = _changed(sim, phase="pending", proposal_id=proposal_id, revision=revision)
        return sim, [_note(sim.tick, "request", "Rollback to v2.3.1 requested", origin), *out]
    if fields.phase != "pending" or fields.proposal_id != proposal_id:
        raise Refused("Proposal is no longer current")
    if name == "cancel":
        sim, out = _changed(sim, phase="degraded", proposal_id=None, revision=revision)
        return sim, [_note(sim.tick, "cancel", "Request cancelled", origin), *out]
    if name == "approve":
        sim, out = _changed(replace(sim, rollback_at=sim.tick), phase="recovering",
                            health="recovering", proposal_id=None, revision=revision)
        return sim, [_note(sim.tick, "approve", "Rollback to v2.3.1 approved", origin), *out]
    raise Refused("Unknown command")
