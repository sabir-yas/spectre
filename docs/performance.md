# Performance

`npm run perf --prefix web` prints these (about 3 minutes). Targets are advisory; CI must not assert timings.

## Environment
Measured 2026-12-28 on Windows 11 (build 26300), Intel Core Ultra 7 155U, 31 GB, Python 3.13.7,
Node 24, headless Chromium, production Next build, API and browser on the same machine. One session.

## Results
| Measure | Target | Measured |
| --- | --- | --- |
| Tick, one run (engine, validation, fold) | p95 < 5 ms | p50 0.045, p95 0.122, max 6.8 ms (n=3600) |
| Event to paint | p95 < 100 ms | p50 3, p95 6, max 18 ms (n=101), see below |
| Reconnect once the network returns | < 3 s | p50 1.35, p95 2.44, max 2.44 s (n=20) |
| Duplicate event applications | 0 | 0 in tests that overlap and triple deliveries |
| Replay divergence | 0 | 0 of 500 scripted runs |
| Clock tick with 100 live runs | none | p50 15.8, p95 32.4, max 281 ms (n=200) |

## Method and limits
- **Tick:** `perf_counter` around one `advance()`, over 3600 ticks of one run.
- **Event to paint:** server `sent_at` to the first animation frame after the next DOM change. It leaves
  out the up to 20 ms a new event waits for the socket to poll, so add that for tick-to-paint.
  Measured on the current minimal page; repeat it with the dashboard.
- **Reconnect:** Playwright closes and refuses the socket for 3 to 4.8 s, then times from allowing it
  until the page shows LIVE. It does not cover a real network adapter dropping.
- **Sizes:** a snapshot is about 130 KB (300 samples, 200 log lines); a mean event is 280 bytes.
- **100 runs:** ticking is synchronous on the event loop, so the worst case stalls every socket.
  Fine for a local demo; before hosting, tick only watched runs or move ticking off the loop.
