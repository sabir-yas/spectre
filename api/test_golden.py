"""Incident 1 must keep behaving exactly as it did before a second incident existed."""
import hashlib
import json

from api.sim.run import Simulation

# Recorded from the engine before incident 2 was added.
GOLDEN = "a4ceaac09b01ee0d5e6cb72fb3b2da9625b5618872bb151ad87b5d73fdebef73"


def fingerprint() -> str:
    run = Simulation("golden", 7, 5)
    run.advance(240)
    seen = list(run.log)
    seen += run.command("propose", "p1", "voice")
    run.advance(5)
    seen += run.command("approve", "p1")
    for _ in range(120):
        seen += run.advance()

    def project(event):
        payload = event.payload
        if event.type == "metrics.sampled":
            return [payload.tick, payload.pool_size, payload.pool_in_use, payload.pool_waiting,
                    {k: v.model_dump() for k, v in payload.services.items()}]
        if event.type == "log.appended":
            return [payload.tick, payload.service, payload.level, payload.message]
        if event.type == "timeline.added":
            return [payload.tick, payload.kind, payload.origin, payload.text]
        return [event.tick, payload.phase, payload.health, payload.version]

    return hashlib.sha256(json.dumps([project(e) for e in seen], sort_keys=True).encode()).hexdigest()


def test_incident_one_is_unchanged():
    assert fingerprint() == GOLDEN
