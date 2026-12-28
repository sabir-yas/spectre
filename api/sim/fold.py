"""state + event -> state. web/lib/reducer.ts must match; a test compares them."""
from .model import HISTORY_LIMIT, LOG_LIMIT, Event, Run


def apply(run: Run, event: Event) -> None:
    """Mutates `run`. The event must be the next one for this run."""
    if event.run_id != run.id or event.seq != run.seq + 1:
        raise ValueError(f"event {event.seq} does not follow {run.seq}")
    run.seq = event.seq
    run.tick = event.tick
    if event.type == "metrics.sampled":
        run.history = [*run.history, event.payload][-HISTORY_LIMIT:]
        run.errors = int(event.payload.services["payments"].error_pct + 0.5)
    elif event.type == "log.appended":
        run.logs = [*run.logs, event.payload][-LOG_LIMIT:]
    elif event.type == "timeline.added":
        run.events = [*run.events, event.payload]
    else:
        for name, value in event.payload:
            setattr(run, name, value)
