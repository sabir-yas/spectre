# Architecture decisions

## 1. Approval is bound to a proposal ID
Phase checks alone let an old tab or a late click approve a proposal the user never saw.
Each proposal gets a random ID; approve and cancel require it. The check and the write share one lock,
so exactly one of several concurrent approvals wins. The lock is per process: with more than one
worker this has to become a conditional write in the database.

This is **not authorization**. Anyone holding the run ID can read the proposal ID and approve.
Voice tools never receive it and have no approve function, which limits the agent, not an attacker.

## 2. Voice tools read through a ref and the server
`@elevenlabs/react` 1.26.8 keeps callbacks fresh but copies `clientTools` once, at `startSession`.
The original tools closed over render state, so during a call `inspect_incident` could not see an
approval. Tools now go through `ToolHost`, whose ref updates when a response arrives, and
`inspect_incident` asks the API. `useConversationClientTool` would also avoid the stale closure,
but its ref only updates on the next render.

## 3. The voice mock sits at the adapter boundary
`NEXT_PUBLIC_VOICE_MOCK=1` (build time, set only by Playwright) swaps the SDK adapter for one that
captures tools at call start, like the SDK. It does not exercise WebRTC, the agent's tool
configuration or the model's behaviour. Those need an opt-in live call.

## 4. The server is the source of truth after any failure
A timeout does not mean a write failed. After any failed mutation the client re-reads the run.
`seq` stops a slow response overwriting newer state. A 404 means the run is gone (API restart).

## 5. Types are generated from OpenAPI
`web/lib/schema.d.ts` comes from the FastAPI models; `npm run check` fails if it is stale.

## 6. Events are the only way state changes
Every change is a versioned envelope (`v`, `run_id`, `seq`, `tick`, `type`, `source`, `payload`) folded
into the run by `api/sim/fold.py`, mirrored in `web/lib/reducer.ts`; a test runs both on the same events.
A run can be rebuilt from `(seed, commands)`. The cost is two folds to keep in step.

## 7. One ordering rule: `seq`
REST responses, snapshots and stream events all carry it. Older state never replaces newer; events apply
only as `seq + 1`; a gap, or a heartbeat ahead of the client, resubscribes from the last applied `seq`.

## 8. Retention and snapshot boundaries
A run keeps its last 1000 events. A cursor inside that window gets exactly what it missed; outside it,
or unknown, gets a snapshot. Snapshots hold 300 samples and 200 log lines. Full history is not stored:
replay regenerates it from the seed and command list, which live only in process memory for now.

## 9. The simulation is causal, not scripted curves
Pool size drives a queue, the queue drives timeouts, and upstream errors follow from dependencies.
Traffic is set so four starved replicas fail exactly 47% of charges; jitter is small enough that the
rounded figure holds for every tested seed. It is a teaching model, not a capacity planner: no retries,
circuit breakers or connection setup cost.

## 10. Simulation time and connection time are separate
The clock (`api/runner.py`) is the only user of wall time on the server. Heartbeats, reconnect and
timeouts use wall time, so pausing or changing speed cannot disconnect a client. Tests use a manual
clock: `SPECTRE_MANUAL_CLOCK=1` adds an `/advance` endpoint that otherwise does not exist.

## Known weaknesses, by priority
| Weakness | Planned with |
| --- | --- |
| No authentication, ownership or rate limits (pause and resume included) | Before hosting |
| Runs live in one process; only the newest 100 are kept, with no TTL or quota | Before hosting |
| A clock tick over 100 runs can stall the event loop (see performance.md) | Before hosting |
| Public agent ID lets anyone spend credits | Before hosting (private agent, short-lived sessions, budget) |
| Charts, graph and timeline UI not built yet | Milestone 2, steps 4 to 7 |
| One scenario where rollback is always right, so diagnosis is untested | Second-scenario milestone |
| Logs reach the model as tool output; only the prompt says they are untrusted | Second-scenario milestone (evals) |
| No CI | Final milestone |
