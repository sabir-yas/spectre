"""Visitors watching live runs against a running stack, all from one machine:

    docker compose -f compose.yaml -f deploy/compose.load.yaml up -d --wait
    python deploy/loadtest.py 10 25 50

Reports how regularly stream messages arrive, request latency and, via `docker stats`, memory and CPU."""
import asyncio
import json
import os
import re
import subprocess
import sys
from statistics import quantiles
from time import perf_counter

import httpx
from websockets.asyncio.client import connect

# Not "localhost": on Windows, trying ::1 first adds about 200 ms to every new connection.
BASE = "http://127.0.0.1:8088"
# Long enough (600) and every run fills its event log: the memory figure that matters.
SECONDS = int(os.environ.get("SPECTRE_LOAD_SECONDS", 45))


def spread(name, values, unit="ms"):
    cuts = quantiles(values, n=100)
    print(f"  {name}: p50 {cuts[49]:.0f} {unit}, p95 {cuts[94]:.0f} {unit}, max {max(values):.0f} {unit}, n={len(values)}")


async def visitor(until, gaps, latencies, bytes_in, failures):
    try:
        async with httpx.AsyncClient(base_url=BASE, headers={"origin": BASE}, timeout=30) as http:
            run = (await http.post("/api/runs")).raise_for_status().json()
            cookie = "; ".join(f"{k}={v}" for k, v in http.cookies.items())
            url = f"{BASE.replace('http', 'ws', 1)}/api/runs/{run['id']}/stream?after={run['seq']}"
            async with connect(url, origin=BASE, additional_headers={"cookie": cookie}, max_size=None) as socket:
                last, asked = None, perf_counter()
                while perf_counter() < until:
                    message = await asyncio.wait_for(socket.recv(), 30)
                    now = perf_counter()
                    bytes_in.append(len(message))
                    if last and json.loads(message)["kind"] == "events":
                        gaps.append((now - last) * 1000)
                    last = now
                    if now - asked > 5:
                        asked = now
                        (await http.get(f"/api/runs/{run['id']}")).raise_for_status()
                        latencies.append((perf_counter() - now) * 1000)
    except Exception as error:
        failures.append(type(error).__name__)


async def sample(until, peaks):
    while perf_counter() < until:
        out = await asyncio.to_thread(subprocess.run, ["docker", "stats", "--no-stream", "--format",
                                      "{{.Name}} {{.CPUPerc}} {{.MemUsage}}", "spectre-api-1", "spectre-web-1"],
                                      capture_output=True, text=True)
        for name, cpu, memory in re.findall(r"(\S+) ([\d.]+)% ([\d.]+)MiB", out.stdout):
            peak = peaks.setdefault(name, [0.0, 0.0, []])
            peak[0] = max(peak[0], float(memory))
            peak[1] = max(peak[1], float(cpu))
            peak[2].append(float(cpu))


async def level(count):
    until = perf_counter() + SECONDS
    gaps, latencies, bytes_in, failures, peaks = [], [], [], [], {}
    watching = [visitor(until, gaps, latencies, bytes_in, failures) for _ in range(count)]
    await asyncio.gather(sample(until, peaks), *watching)
    print(f"{count} watched runs for {SECONDS} s: {len(failures)} failed {sorted(set(failures))}")
    if len(gaps) > 1:
        spread("gap between event messages (a tick every 400 ms)", gaps)
    if len(latencies) > 1:
        spread("GET run", latencies)
    print(f"  received {sum(bytes_in) / SECONDS / 1024 / count:.1f} KiB/s per watcher, before compression")
    for name, (memory, cpu, all_cpu) in peaks.items():
        print(f"  {name}: peak {memory:.0f} MiB, CPU mean {sum(all_cpu) / len(all_cpu):.0f}% peak {cpu:.0f}%")


async def main():
    for count in map(int, sys.argv[1:] or ["10"]):
        await level(count)
        await asyncio.sleep(3)


asyncio.run(main())
