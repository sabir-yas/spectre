# Performance

`npm run perf --prefix web` prints these (about 3 minutes). Targets are advisory; CI must not assert timings.

## Environment
Measured 2026-12-29 on Windows 11 (build 26300), Intel Core Ultra 7 155U, 31 GB, Python 3.13.7,
Node 24, headless Chromium, production Next build, API and browser on the same machine. One session.

## Results
| Measure | Target | Measured |
| --- | --- | --- |
| Tick, incident 1 (engine, validation, fold) | p95 < 5 ms | p50 0.068, p95 0.207, max 13.2 ms (n=3600) |
| Tick, incident 2 | p95 < 5 ms | p50 0.065, p95 0.208, max 3.6 ms (n=3600) |
| Event to paint, full dashboard | p95 < 100 ms | p50 19, p95 32, max 48 ms (n=100), see below |
| Reconnect once the network returns | < 3 s | p50 1.47, p95 2.58, max 2.58 s (n=20) |
| Duplicate event applications | 0 | 0 in tests that overlap and triple deliveries |
| Replay divergence, both incidents | 0 | 0 of 500 scripted runs |
| Clock tick, 10 watched runs | none | p50 0.8, p95 6.8, max 17 ms (n=500) |
| Clock tick, 25 watched runs | none | p50 2.6, p95 7.1, max 24 ms (n=500) |
| Clock tick, 100 watched runs | none | p50 11.9, p95 26.5, max 260 ms (n=500) |
| Create a run | none | under 0.1 ms p95 once the history template exists |
| Score all 16 fixture traces | none | p50 0.44, p95 3.3 ms (n=100) |

## Load on the production containers
`deploy/loadtest.py`: N visitors each create a run and watch it for 45 s through Caddy, asking for a full
snapshot every 5 s, against `compose.yaml` plus `deploy/compose.load.yaml` on Docker Desktop (14 logical
CPUs). The second set limits the API container to 0.2 CPU as a rough stand-in for a small burstable server;
it is not a measurement of Lightsail. A run ticks every 400 ms. No run failed at any level.

| Watched runs | API peak memory | Caddy peak | Gap between updates, p95 / max | Full snapshot, p95 |
| --- | --- | --- | --- | --- |
| 10 | 54 MiB | 29 MiB | 422 / 455 ms | 144 ms |
| 25 | 75 MiB | 44 MiB | 427 / 464 ms | 244 ms |
| 50 | 107 MiB | 59 MiB | 452 / 574 ms | 404 ms |
| 10, 0.2 CPU | 55 MiB | 30 MiB | 423 / 483 ms | 346 ms |
| 25, 0.2 CPU | 77 MiB | 45 MiB | 471 / 610 ms | 560 ms |
| 50, 0.2 CPU | 107 MiB | 61 MiB | 565 / 1100 ms | 1007 ms |

Watchers received about 2.4 KiB/s each.

**Those memory figures are for young runs and understate a busy server.** A run keeps its last 1000 events,
which takes some minutes to fill. The capacity figure is the ten-minute run below: 50 watched runs, each
container held to its `mem_limit` with swap disabled (`memswap_limit` equal to it), on commit `797e83f`.

| 50 watched runs for 600 s | Result |
| --- | --- |
| API peak (cgroup `memory.peak`) | 201 MiB of a 384 MiB limit |
| Caddy peak | 87 MiB of a 128 MiB limit |
| Failed visitors, out-of-memory kills, restarts | 0, 0, 0 |
| Gap between updates | p50 401, p95 454, max 728 ms (n=72757) |

Together under 300 MiB. What Ubuntu and Docker need beside them on a 1 GB server is not measured here.
The snapshot figures are bursts, because every simulated visitor asks at once: one request alone takes 6 ms
(median of 40) and compresses from 118 KB to 4 KB.

## Method and limits
- **Tick:** `perf_counter` around one `advance()`, over 3600 ticks of one run.
- **Event to paint:** server `sent_at` to the first animation frame after the next DOM change. It leaves
  out the up to 20 ms a new event waits for the socket to poll, so add that for tick-to-paint.
- **Reconnect:** Playwright closes and refuses the socket for 3 to 4.8 s, then times from allowing it
  until the page shows Live. It does not cover a real network adapter dropping.
- **Sizes:** a snapshot is up to about 147 KB (300 samples, 200 log lines); a mean event is 320 bytes. A mean
  fixture trace is 1.6 KB; a recorded session is capped at 512 KB, and 200 are kept.
- **Not measured:** loading the workspace with many stored sessions. It reads and scores every file.
- **Garbage collection:** the long pauses at 100 runs are mostly the collector. Startup objects are
  frozen out of it, and production allows 50 runs.
