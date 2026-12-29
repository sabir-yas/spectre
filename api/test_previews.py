"""The launch screen draws each incident before any run exists, from web/lib/previews.json.
This keeps that file equal to the simulation. Rewrite it with: python -m api.test_previews"""
import json
from pathlib import Path

from .sim import engine
from .sim.run import Simulation

FILE = Path(__file__).parent.parent / "web" / "lib" / "previews.json"


def build() -> list[dict]:
    previews = []
    for incident in (1, 2):
        run = Simulation("preview", engine.DEFAULT_SEED, 5, incident)
        run.advance(engine.HISTORY_TICKS)  # what the store does for a new run
        state = run.state
        payments = [s.services["payments"] for s in state.history[-240::4]]
        previews.append({"incident": incident, "errors": state.errors,
                         "p95_ms": round(state.history[-1].services["payments"].p95_ms),
                         "series": [m.error_pct for m in payments] + [state.history[-1].services["payments"].error_pct]})
    return previews


def test_previews_match_the_simulation():
    assert json.loads(FILE.read_text()) == build()


if __name__ == "__main__":
    FILE.write_text(json.dumps(build()) + "\n", newline="\n")
