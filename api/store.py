"""In-memory runs: who owns each, how long it lives and which ones the clock moves.
The lock makes every check-and-write one step, across request threads."""
from collections import deque
from contextlib import contextmanager
from copy import copy
from dataclasses import dataclass
from threading import Lock
from time import monotonic
from uuid import uuid4

from .messages import EventsMessage, SnapshotMessage
from .sim import engine
from .sim.model import Incident, Origin, Run
from .sim.run import MAX_TICKS, RETAINED_EVENTS, Simulation


class UnknownRun(KeyError):
    pass


class Busy(Exception):
    """Every slot belongs to someone who is still using it."""


@dataclass
class Held:
    simulation: Simulation
    owner: str | None
    address: str | None
    created: float
    seen: float
    watchers: int = 0


class Store:
    def __init__(self, speed: float = 5, seed: int = engine.DEFAULT_SEED, *, max_runs: int = 10,
                 per_owner: int = 2, per_address: int = 4, idle_s: float = 600, max_s: float = 1800,
                 evict_after_s: float = 30, clock=monotonic):
        self.speed, self.seed, self.clock = speed, seed, clock
        self.max_runs, self.per_owner, self.per_address = max_runs, per_owner, per_address
        self.idle_s, self.max_s, self.evict_after_s = idle_s, max_s, evict_after_s
        self._runs: dict[str, Held] = {}
        self._templates: dict[Incident, Simulation] = {}
        self._lock = Lock()

    def __len__(self) -> int:
        return len(self._runs)

    def _get(self, key: str) -> Simulation:
        """Caller holds the lock."""
        if key not in self._runs:
            raise UnknownRun(key)
        return self._runs[key].simulation

    def _used(self, key: str) -> Simulation:
        """Like _get, for something a person did, which keeps the run alive."""
        simulation = self._get(key)
        self._runs[key].seen = self.clock()
        return simulation

    @staticmethod
    def _copy(simulation: Simulation) -> Run:
        # Shallow is enough: apply() replaces lists and never mutates them.
        return simulation.state.model_copy()

    def _new(self, incident: Incident) -> Simulation:
        """Every run starts with the same history, so it is simulated once and cloned."""
        template = self._templates.get(incident)
        if not template:
            template = Simulation("template", self.seed, self.speed, incident)
            template.advance(engine.HISTORY_TICKS)
            self._templates[incident] = template
        clone = copy(template)
        clone.run_id = uuid4().hex
        clone.state = template.state.model_copy(update={"id": clone.run_id})
        clone.log, clone.commands = deque(maxlen=RETAINED_EVENTS), []
        return clone

    def warm(self) -> None:
        with self._lock:
            for incident in (1, 2):
                self._new(incident)

    def _expired(self, held: Held, now: float) -> bool:
        return now - held.created > self.max_s or (not held.watchers and now - held.seen > self.idle_s)

    def _sweep(self, now: float) -> None:
        for key in [k for k, held in self._runs.items() if self._expired(held, now)]:
            del self._runs[key]

    def _make_room(self, mine: list[str], limit: int, now: float, grace: float) -> None:
        """Drop the least recently used unwatched run of a group that is at its limit."""
        if len(mine) < limit:
            return
        idle = [k for k in mine if not self._runs[k].watchers and now - self._runs[k].seen >= grace]
        if not idle:
            raise Busy
        del self._runs[min(idle, key=lambda k: self._runs[k].seen)]

    def create(self, incident: Incident = 1, owner: str | None = None, address: str | None = None) -> Run:
        with self._lock:
            now = self.clock()
            self._sweep(now)
            if owner is not None:  # your own older runs go first, watched or not: restarting must work
                mine = [k for k, held in self._runs.items() if held.owner == owner]
                over = len(mine) - self.per_owner + 1
                if len(self._runs) >= self.max_runs:
                    over = max(over, 1)
                for key in mine[:max(0, over)]:
                    del self._runs[key]
            if address is not None:
                self._make_room([k for k, held in self._runs.items() if held.address == address],
                                self.per_address, now, self.evict_after_s)
            self._make_room(list(self._runs), self.max_runs, now, self.evict_after_s)
            simulation = self._new(incident)
            self._runs[simulation.run_id] = Held(simulation, owner, address, now, now)
            return self._copy(simulation)

    def require(self, key: str, owner: str) -> None:
        """Someone else's run looks exactly like one that does not exist."""
        with self._lock:
            held = self._runs.get(key)
            if not held or not owner or held.owner != owner:
                raise UnknownRun(key)

    @contextmanager
    def watch(self, key: str, limit: int = 4):
        """While a stream is open the run moves with the clock."""
        with self._lock:
            self._get(key)
            held = self._runs[key]
            if held.watchers >= limit:
                raise Busy
            held.watchers += 1
        try:
            yield
        finally:
            with self._lock:
                held.watchers -= 1
                held.seen = self.clock()

    def snapshot(self, key: str) -> Run:
        with self._lock:
            return self._copy(self._used(key))

    def history(self, key: str):
        """What is needed to re-simulate a run: (incident, commands, latest tick)."""
        with self._lock:
            simulation = self._get(key)
            return simulation.incident, list(simulation.commands), simulation.sim.tick

    def command(self, key: str, name: str, proposal_id: str | None = None,
                origin: Origin = "manual") -> Run:
        with self._lock:
            simulation = self._used(key)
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
        """Move the runs somebody is watching. The rest wait, costing nothing, until they expire."""
        with self._lock:
            self._sweep(self.clock())
            for held in self._runs.values():
                simulation = held.simulation
                if not held.watchers or simulation.state.paused:
                    continue
                if simulation.sim.tick >= MAX_TICKS:
                    simulation.command("pause")
                else:
                    simulation.advance()
