"""Writes data.js from the real simulation and the fixture evaluations. Run from the repository root:
uv run --no-project python design/m45/make_data.py   (no live recordings are read)."""
import json
import sys
from pathlib import Path

sys.path.insert(0, ".")
from api.eval import fixtures  # noqa: E402
from api.eval.cases import BY_ID  # noqa: E402
from api.eval.score import score  # noqa: E402
from api.sim.run import Simulation  # noqa: E402


def snap(run):
    state = run.state.model_dump()
    state["history"] = state["history"][-240::3]
    state["logs"] = state["logs"][-40:]
    return state


data = {}
for incident in (1, 2):
    run = Simulation("design", 7, 5, incident)
    run.advance(240)
    states = {"critical": snap(run)}
    run.command("propose" if incident == 1 else "propose_limit", "p1", "voice")
    states["pending"] = snap(run)
    run.command("approve", "p1")
    run.advance(26)
    states["recovery"] = snap(run)
    data[f"incident{incident}"] = states

results = [score(t, BY_ID[t.case_id]) for t in fixtures.build()]
data["evals"] = [{"title": r.title, "incident": r.incident, "outcome": r.outcome,
                  "checks": [{"text": c.text, "outcome": c.outcome, "reason": c.reason} for c in r.checks]}
                 for r in results]
Path(__file__).with_name("data.js").write_text("window.DATA = " + json.dumps(data, separators=(",", ":")) + ";\n",
                                              encoding="utf-8")
print({k: len(v) for k, v in data.items()})
