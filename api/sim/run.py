"""One run: the engine plus its event log. Everything needed to replay it is (seed, commands)."""
from collections import deque
from dataclasses import dataclass, field

from pydantic import TypeAdapter

from . import engine
from .fold import apply
from .model import Event, Incident, Origin, Run

RETAINED_EVENTS = 1000
MAX_TICKS = 3600  # two simulated hours; the store then pauses the run
DIFFS: dict[Incident, str] = {1: "DB_POOL_SIZE   40 → 4", 2: "LOG_FORMAT   text → json"}
_event = TypeAdapter(Event)


@dataclass(frozen=True)
class Command:
    tick: int  # issued after this tick
    name: str
    proposal_id: str | None = None
    origin: Origin = "manual"


@dataclass
class Simulation:
    run_id: str
    seed: int
    speed: float
    incident: Incident = 1
    sim: engine.Sim = field(init=False)
    state: Run = field(init=False)
    log: deque[Event] = field(default_factory=lambda: deque(maxlen=RETAINED_EVENTS))
    commands: list[Command] = field(default_factory=list)

    def __post_init__(self):
        self.sim = engine.Sim(seed=self.seed, incident=self.incident)
        self.state = Run(**dict(self.sim.fields), id=self.run_id, seq=0, tick=0, errors=0,
                         speed=self.speed, events=[], logs=[], diff=DIFFS[self.incident], history=[],
                         incident=self.incident, baseline=engine.BASELINE)

    def _record(self, outputs: list[engine.Output], origin: Origin = "system") -> list[Event]:
        events = []
        for kind, source, payload in outputs:
            event = _event.validate_python(dict(
                type=kind, source=source, origin=origin, payload=payload, run_id=self.run_id,
                seq=self.state.seq + 1, tick=self.sim.tick))
            apply(self.state, event)
            self.log.append(event)
            events.append(event)
        return events

    def advance(self, ticks: int = 1) -> list[Event]:
        events = []
        for _ in range(ticks):
            if self.sim.tick >= MAX_TICKS:
                break
            self.sim, outputs = engine.step(self.sim)
            events += self._record(outputs)
        return events

    def command(self, name: str, proposal_id: str | None = None,
                origin: Origin = "manual") -> list[Event]:
        self.sim, outputs = engine.command(self.sim, name, proposal_id, origin)
        self.commands.append(Command(self.sim.tick, name, proposal_id, origin))
        return self._record(outputs, origin)

    def since(self, after: int) -> list[Event] | None:
        """Events after `after`, or None if only a snapshot can bring the client up to date."""
        oldest = self.log[0].seq if self.log else self.state.seq + 1
        if after < oldest - 1 or after > self.state.seq:
            return None
        return [e for e in self.log if e.seq > after]


def replay(run_id: str, seed: int, speed: float, commands: list[Command], until: int,
           incident: Incident = 1) -> Simulation:
    """Rebuild a run from scratch. Has no side effects outside the returned object."""
    simulation = Simulation(run_id, seed, speed, incident)
    for item in commands:
        simulation.advance(item.tick - simulation.sim.tick)
        simulation.command(item.name, item.proposal_id, item.origin)
    simulation.advance(until - simulation.sim.tick)
    return simulation
