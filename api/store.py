"""In-memory runs. The lock makes every check-and-write one step, across request threads."""
from random import Random
from threading import Lock
from uuid import uuid4

from .messages import EventsMessage, SnapshotMessage
from .sim import engine
from .sim.model import Incident, Origin, Run
from .sim.run import MAX_TICKS, Simulation

MAX_RUNS = 100  # ponytail: oldest run is evicted; per-user quotas and a TTL before hosting


class UnknownRun(KeyError):
    pass


class Store:
    def __init__(self, speed: float = 5, seed: int = engine.DEFAULT_SEED):
        self.speed, self.seed = speed, seed
        self._runs: dict[str, Simulation] = {}
        self._lock = Lock()

    def _get(self, key: str) -> Simulation:
        """Caller holds the lock."""
        if key not in self._runs:
            raise UnknownRun(key)
        return self._runs[key]

    @staticmethod
    def _copy(simulation: Simulation) -> Run:
        # Shallow is enough: apply() replaces lists and never mutates them.
        return simulation.state.model_copy()

    def create(self, incident: Incident = 1) -> Run:
        simulation = Simulation(uuid4().hex, self.seed, self.speed, incident)
        simulation.advance(engine.HISTORY_TICKS)
        with self._lock:
            self._runs[simulation.run_id] = simulation
            while len(self._runs) > MAX_RUNS:
                del self._runs[next(iter(self._runs))]
            return self._copy(simulation)

    def snapshot(self, key: str) -> Run:
        with self._lock:
            return self._copy(self._get(key))

    def history(self, key: str):
        """What is needed to re-simulate a run: (incident, commands, latest tick)."""
        with self._lock:
            simulation = self._get(key)
            return simulation.incident, list(simulation.commands), simulation.sim.tick

    def command(self, key: str, name: str, proposal_id: str | None = None,
                origin: Origin = "manual") -> Run:
        with self._lock:
            simulation = self._get(key)
            if name in engine.PROPOSALS:
                proposal_id = uuid4().hex  # unguessable, unlike anything derived from the seed
            simulation.command(name, proposal_id, origin)
            return self._copy(simulation)

    def since(self, key: str, after: int) -> SnapshotMessage | EventsMessage | None:
        """What a client at `after` is missing, or None if it is current."""
        with self._lock:
            simulation = self._get(key)
            if after == simulation.state.seq:
                return None
            events = simulation.since(after)
            if events is None:
                return SnapshotMessage(run=self._copy(simulation))
            return EventsMessage(events=events)

    def advance(self, key: str, ticks: int) -> Run:
        """Step one run by hand. Paused runs stay put."""
        with self._lock:
            simulation = self._get(key)
            if not simulation.state.paused:
                simulation.advance(ticks)
            return self._copy(simulation)

    def tick(self) -> None:
        with self._lock:
            for simulation in self._runs.values():
                if simulation.state.paused:
                    continue
                if simulation.sim.tick >= MAX_TICKS:
                    simulation.command("pause")
                else:
                    simulation.advance()
