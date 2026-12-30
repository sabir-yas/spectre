"""Advisory measurements. Run: uv run --no-project python -m api.bench"""
import gc
import platform
from random import Random
from statistics import quantiles
from time import perf_counter

from .eval import fixtures
from .eval.cases import BY_ID
from .eval.score import score
from .sim.engine import Refused
from .sim.run import Simulation, replay
from .store import Store


def report(label, seconds):
    cuts = quantiles(seconds, n=100)
    print(f"{label}: p50 {cuts[49] * 1000:.3f} ms, p95 {cuts[94] * 1000:.3f} ms, "
          f"max {max(seconds) * 1000:.3f} ms, n={len(seconds)}")


def timed(work):
    started = perf_counter()
    work()
    return perf_counter() - started


def scripted(seed):
    """A run with commands at random moments, including ones that get refused."""
    random, run = Random(seed), Simulation("bench", seed, 5, 1 + seed % 2)
    run.advance(240)
    for i in range(12):
        run.advance(random.randint(0, 20))
        name = random.choice(["propose", "propose_limit", "approve", "cancel", "pause", "resume"])
        try:
            run.command(name, f"p{i}" if name.startswith("propose") else run.state.proposal_id)
        except Refused:
            pass
    run.advance(60)
    return run


def evaluation():
    """Scoring every fixture, which is what one load of the workspace does before stored sessions."""
    traces = fixtures.build()
    report(f"score {len(traces)} traces", [timed(lambda: [score(t, BY_ID[t.case_id]) for t in traces]) for _ in range(100)])
    print(f"mean fixture trace {sum(len(t.model_dump_json()) for t in traces) // len(traces)} bytes")


def main():
    print(platform.platform(), platform.processor(), "Python", platform.python_version())

    run = Simulation("bench", 7, 5)
    ticks = [timed(run.advance) for _ in range(3600)]
    report("one run, one tick (engine + validate + fold)", ticks)

    # Set up as the server is: history templates built, startup objects frozen out of collection.
    for count in (10, 25, 100):
        store = Store(max_runs=count)
        store.warm()
        gc.freeze()
        created = []
        watching = []
        for _ in range(count):
            created.append(timed(lambda: watching.append(store.watch(store.create().id))))
            watching[-1].__enter__()
        report(f"create a run, up to {count}", created)
        report(f"clock tick with {count} watched runs", [timed(store.tick) for _ in range(500)])
        for watch in watching:
            watch.__exit__(None, None, None)

    diverged = 0
    for seed in range(500):
        live = scripted(seed)
        rebuilt = replay("bench", seed, 5, live.commands, live.sim.tick, live.incident)
        diverged += rebuilt.state != live.state or list(rebuilt.log) != list(live.log)
    print(f"replay divergence: {diverged} of 500 scripted runs")

    live = scripted(1)
    print(f"snapshot {len(live.state.model_dump_json())} bytes, "
          f"mean event {sum(len(e.model_dump_json()) for e in live.log) // len(live.log)} bytes")

    run = Simulation("bench", 7, 5, 2)
    report("incident 2, one tick", [timed(run.advance) for _ in range(3600)])
    evaluation()


if __name__ == "__main__":
    main()
