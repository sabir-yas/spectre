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
`revision` stops a slow read overwriting newer state. A 404 means the run is gone (API restart).

## 5. Types are generated from OpenAPI
`web/lib/schema.d.ts` comes from the FastAPI models; `npm run check` fails if it is stale.

## Known weaknesses, by priority
| Weakness | Planned with |
| --- | --- |
| No authentication, ownership or rate limits | Before hosting |
| Runs live in one process, never expire and grow without bound | Before hosting |
| Public agent ID lets anyone spend credits | Before hosting (private agent, short-lived sessions, budget) |
| Telemetry is two static strings and recovery is instant | Telemetry milestone |
| No push channel: a tab only learns of outside changes when it acts | Telemetry milestone (sequenced WebSocket) |
| One scenario where rollback is always right, so diagnosis is untested | Second-scenario milestone |
| Logs reach the model as tool output; only the prompt says they are untrusted | Second-scenario milestone (evals) |
| No CI | Final milestone |
