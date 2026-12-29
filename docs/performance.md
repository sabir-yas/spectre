# Performance

`npm run perf --prefix web` prints these (about 3 minutes). Targets are advisory; CI must not assert timings.

## Environment
Measured 2026-12-28 on Windows 11 (build 26300), Intel Core Ultra 7 155U, 31 GB, Python 3.13.7,
Node 24, headless Chromium, production Next build, API and browser on the same machine. One session.

## Results
| Measure | Target | Measured |
| --- | --- | --- |
| Tick, incident 1 (engine, validation, fold) | p95 < 5 ms | p50 0.099, p95 0.203, max 17.8 ms (n=3600) |
| Tick, incident 2 | p95 < 5 ms | p50 0.066, p95 0.177, max 10.8 ms (n=3600) |
| Event to paint, full dashboard | p95 < 100 ms | p50 18, p95 38, max 59 ms (n=100), see below |
| Reconnect once the network returns | < 3 s | p50 1.67, p95 2.93, max 2.93 s (n=20), little margin |
| Duplicate event applications | 0 | 0 in tests that overlap and triple deliveries |
| Replay divergence, both incidents | 0 | 0 of 500 scripted runs |
| Clock tick with 100 live runs | none | p50 12.7, p95 27.7, max 325 ms (n=200) |
| Score all 16 fixture traces | none | p50 0.49, p95 1.04 ms (n=100) |

## Method and limits
- **Tick:** `perf_counter` around one `advance()`, over 3600 ticks of one run.
- **Event to paint:** server `sent_at` to the first animation frame after the next DOM change. It leaves
  out the up to 20 ms a new event waits for the socket to poll, so add that for tick-to-paint.
  On the earlier minimal page it was p50 3, p95 6 ms; the dashboard redraws charts, graph and logs
  on every batch.
- **Reconnect:** Playwright closes and refuses the socket for 3 to 4.8 s, then times from allowing it
  until the page shows Live. It does not cover a real network adapter dropping.
- **Sizes:** a snapshot is about 147 KB (300 samples, 200 log lines); a mean event is 320 bytes. A mean
  fixture trace is 1.6 KB; a recorded session is capped at 512 KB, and 200 are kept.
- **Not measured:** loading the workspace with many stored sessions. It reads and scores every file.
- **100 runs:** ticking is synchronous on the event loop, so the worst case stalls every socket.
  Fine for a local demo; before hosting, tick only watched runs or move ticking off the loop.
