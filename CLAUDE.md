# Spectre engineering brief
Build a portfolio-quality ElevenLabs Agents demo for an experienced Python and TypeScript engineer.
Optimize for a reviewer who has 90 seconds, no account, and no microphone.
Read README.md and run its checks before changing behavior.

## Current boundaries
- api/sim is the pure simulation, api/store.py owns state, api/main.py is transport. api/eval holds the
  evaluation cases and ground truth; sim, store and stream code never import it. Commands are POST /runs/{key}/{action}; /runs/{key}/stream is a read-only WebSocket.
- web/app/page.tsx composes web/components; web/lib holds the API adapter, run state, UI state, the six ElevenLabs client tools and the scripted demo. Never expose approval as an agent tool.
- Approval is currently a UI convention. Anyone with the run ID can call the API. No auth, persistence, TTL or real infrastructure. See docs/decisions.md.
- Preserve free manual mode. Keep synthetic data explicitly labeled. Never run paid tests, publish, or provision resources without user direction.
- Keep changes small and runnable. Report commands, observed results and remaining limitations. Never invent benchmark numbers.

## First assignment — make the demo reproducible
1. Add Playwright tests that start both local services and cover the README walkthrough without a live agent.
2. Extract typed API and voice adapters. Generate types from FastAPI OpenAPI if useful.
   Mock the voice boundary to drive the same tools as a live call. Test that tool callbacks
   always see the latest state, including after approval, and cannot approve.
3. Give proposals unique IDs and require the current ID to approve or cancel.
   Add pytest cases for stale approvals after cancel/re-propose, concurrent approvals,
   invalid IDs and independent runs. Exactly one concurrent approval should succeed.
4. Handle latency, duplicate clicks and API restarts with accessible feedback.
   Verify keyboard navigation and mobile layout. Document one command for the full offline suite.
Stop after this milestone and summarize evidence.

## Later milestones
- Replace static events with seeded time-series telemetry. Stream sequenced events over WebSocket,
  support reconnect from last sequence and render a synchronized chart, logs, conversation and tool timeline.
  Simulate gradual recovery. Replay must reproduce final state without repeating side effects.
- Add a second scenario where rollback is wrong. Evaluate diagnosis, tool selection, false success
  and time to first useful action. Separate deterministic results from opt-in paid voice trials.
- Before hosting, add authenticated session ownership, server-side approval checks, expiry,
  rate limits, short-lived private-agent sessions, redaction and a hard usage budget.
  Keep the public walkthrough free. Add Postgres for durable traces when needed.
  Introduce Redis only if multiple workers need event fan-out.
- Ship CI, a short architecture decision record, measured results and a 90-second demo.
  Keep the sandbox isolated from real deployment credentials.
