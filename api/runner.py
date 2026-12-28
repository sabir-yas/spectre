"""The clock. Only this file knows about wall time; connections never depend on it."""
import asyncio
import logging

from .sim.engine import TICK_SECONDS
from .store import Store


async def run_clock(store: Store, interval: float | None = None) -> None:
    interval = interval or TICK_SECONDS / store.speed
    loop = asyncio.get_running_loop()
    due = loop.time()
    while True:
        due = max(due + interval, loop.time() - interval)  # never burst to catch up
        await asyncio.sleep(max(0, due - loop.time()))
        try:
            store.tick()
        except Exception:
            logging.getLogger("spectre").exception("tick failed")
