"""Prints a recorded stretch of a run so the TypeScript reducer can be checked against Python."""
import json

from .engine import HISTORY_TICKS
from .run import Simulation

simulation = Simulation("fixture", 7, 5)
simulation.advance(HISTORY_TICKS)
start = simulation.state.model_dump(mode="json")
simulation.command("propose", "p1", "voice")
simulation.command("pause")
simulation.command("resume")
simulation.command("approve", "p1")
simulation.advance(80)
print(json.dumps({"start": start, "events": [e.model_dump(mode="json") for e in simulation.since(start["seq"])],
                  "end": simulation.state.model_dump(mode="json")}))
