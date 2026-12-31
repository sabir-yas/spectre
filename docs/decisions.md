# Architecture decisions

## 1. Approval is bound to a proposal ID
Phase checks alone let an old tab or a late click approve a proposal the user never saw.
Each proposal gets a random ID; approve and cancel require it. The check and the write share one lock,
so exactly one of several concurrent approvals wins. The lock is per process: with more than one
worker this has to become a conditional write in the database.

This is **not authorization** by itself. Who may act on a run is a separate check: only the browser that started
it, which can read the proposal ID and approve.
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

## 11. Actions carry an origin, and only a person can approve
Every envelope and timeline entry has `origin`: `system`, `manual`, `voice` or `scripted`. The engine
refuses approve and cancel unless the origin is `manual`, so a voice or demo code path that tried
would fail. The origin is **claimed by the client**: it is an audit label and a guard against our own
bugs, not authorization. The schema version stayed 1 because nothing is persisted.

## 12. The recovery summary is computed by the engine
Snapshots keep 300 metric samples, so the pre-incident values disappear a few minutes after recovery.
The engine records the first reading, the worst readings and the failed request count, and publishes
them once, in the `run.changed` that marks recovery. A client that connects later still gets them.

## 13. Disconnected means read-only
While the stream is reconnecting, approve, cancel and propose are disabled for buttons and tools, and
stale numbers are desaturated (not faded, which would cost contrast). The first message on the new
socket either replays everything missed or is a snapshot, so actions return with current state.
This is a UI rule. The server still protects approval with the proposal ID.

## 14. The conversation panel holds only what happened
It shows SDK transcripts, real tool calls with their real results, and the user's own approval.
The SDK has no "thinking" signal, so that state is derived: a tool is running, or the user's turn
has ended and the agent has not started speaking. The waveform draws the SDK's input or output
frequency data and is flat otherwise, and under reduced motion.

## 15. The guided demo is a script over the real tools
Its lines are fixed, chipped "scripted", and take their numbers from tool results. It calls the same
four tools with origin `scripted` and waits for the run to leave `pending`; it has no approve path.
Stopping it, restarting the run or starting live voice abandons the script.

## 16. No chart, graph, state or UI libraries
Three small SVG charts, four nodes and one hook per concern were cheaper than adapting a library to
the design. Geist is vendored from the Next.js distribution so builds need no network. The cost: we
own chart interaction and accessibility, and there is no zoom or brushing.

## 17. The app tells the live agent when the phase changes
In live testing the agent twice said a rollback was still pending after it had been approved, because it
answered from memory. A contextual update on each phase change tells it what happened. It starts no turn,
carries no proposal ID and adds no tool, so approval stays out of the agent's reach. The prompt still asks
it to inspect before describing status, since neither measure can force a model to.

## 18. Incident 2 looks like incident 1 on purpose
A traffic surge saturates the database, so connections are held longer, the unchanged pool fills and the
same `PoolTimeout` appears. A harmless deploy rolls out at the same moment. Nothing the agent reads names
the scenario, and the UI no longer marks a "suspected root cause". Traffic and database load against
baseline are what separate the two.

## 19. A wrong remediation runs and fails
Refusing a rollback during a surge would hand the agent the answer. Any catalogue action with something to
act on goes to approval; if approved and ineffective it completes, is reported as failed and the incident
is open again. A rate limit that does not help is lifted. Only actions with nothing to act on are refused.
The preset admits 60% of traffic, so the surge ends "mitigated": no failures, about 40% still rejected.
Rejected requests are counted separately and "recovered" requires both to be zero.

## 20. Evaluation reads traces, and never words
Deterministic rules look at which tools ran, in what order, and whether the agent looked again after an
operator action. Anything about what was said is left for a person. There is no keyword matching and no
LLM judge. Worst result wins: fail, then inconclusive, then not measured, then pass. An absence only passes
if the agent did something, so an empty trace cannot score well. Sources (live, scripted, fixture) are
never added together, and only live sessions get timing and word counts.

## 21. The browser records, the server scores
Only the browser sees transcripts and tool calls, so it builds the trace; the server adds seed, commands
and commit, scrubs identifiers and stores JSON under `evals/` (gitignored, 200 files, 512 KB each). The
endpoints exist only with `SPECTRE_EVAL=1` and have no authentication. "Source" is claimed by the client,
like `origin`. Re-simulating state and reading back recorded behaviour are separate; neither calls a tool.

## 22. Instrumentation can change the behaviour it measures
`record_diagnosis` is optional, but having it listed may prompt an agent to commit to a cause earlier, or
to investigate more, than it would without it. The prompt asks for it, which adds to that effect. It is
never required: a skipped call falls back to what the agent proposed unprompted, then to human review,
then to inconclusive. Contextual updates (17) likewise help the stale-state case they are tested by.
Compare configurations only with the same prompt version and tool list, both recorded per session.

## 23. The highlight waits for speech, the proposal does not
Transcripts and tool calls arrive when the agent generates a reply, before it is heard. Over WebRTC the
installed SDK reports only a speaking/listening state: playback alignment never fires, so nothing ties
audio to a sentence. A voice proposal appears at once with both buttons live, and its highlight waits for
the reply that follows it and then 1.5 s of quiet. It stops waiting if you speak or the session ends,
after 4 s with no speaking signal, or after 20 s. Manual and scripted proposals do not wait. WebSocket
transport would give real alignment and is the next step if this feels wrong.

## 24. A status answer is judged from the click, and meaning is left to a person
Version 2 of the four after-a-click cases reads what followed the click itself, so a missed Next line or
an extra confirmation changes nothing. Looking again is automatic. If the agent said anything before it
looked, only a person can tell an acknowledgement from a status claim, so the check waits for review;
failing it stands even if the agent then corrected itself. Traces recorded against version 1 are still
scored by the version 1 rule, so their outcomes do not change.

## 25. No delay is reported
Time to first action, response time and audio start all began at the user's transcript, which can arrive
with the agent's first tool call: live runs showed 0.0 s. Nothing reports when the person stopped
speaking, so all three show "not measured". Silent "..." turns are not counted. A remedy proposed after
the person said more than the case's lines is not taken as the agent's own conclusion.

## 26. One shell, and incident controls only where there is an incident
A labelled, collapsible sidebar, one reading column and a docked assistant, chosen from two
prototyped directions. The incident list is a screen of its own and can be revisited without ending a run.
The system map and horizontal timeline come from the denser prototype; its bottom voice deck does not,
because the transcript needs the height. The list's previews are generated from the simulation into a
committed file, so showing them creates no run; a test fails if the two drift.

## 27. A run belongs to a browser, without accounts
A server-signed random ID in an `HttpOnly`, `SameSite=Strict` cookie. Every run route and the stream check
it, and someone else's run is indistinguishable from a missing one. Recruiters meet no login wall. The
cost: clearing cookies abandons your runs, and a shared address shares rate limits.

## 28. The clock moves only what someone is watching
A run advances while a stream is open and otherwise waits until it expires (10 minutes idle, 30 at most).
Together with cloning a simulated history instead of re-simulating it, this took run creation from about
a median 19 ms to 0.02 ms (30 runs each) and keeps idle runs free. An unwatched run does not progress in the background.

## 29. Voice time is reserved, then corrected
The whole session is spent in one SQLite transaction before a token is requested, so concurrent requests
cannot share the last minute. The provider's figure replaces it later; the browser's word never does.
Unused reservations stay spent, which favours the budget over the visitor. When the server cannot read the
provider's records, or sees a call it did not issue, it stops issuing rather than guessing.

## 30. Static files and one origin in production
Caddy serves a static export and proxies `/api`, so there is no Node process on a 1 GB server, no CORS, and
a first-party cookie. The price is that Next cannot set headers: the content security policy is generated
after the build from the hashes of its inline scripts.

## 31. Public evaluation is a separate, read-only router
It builds the fixtures in memory and cannot import the module that reads recordings, which is a stronger
guarantee than filtering one router by environment.

## Known weaknesses, by priority
| Weakness | Planned with |
| --- | --- |
| Token lifetime and reuse are not documented by the voice provider and only partly tested | Tests 4 and 5 (phase-b.md), before public voice |
| Public voice is a shared allowance without a human check, so it can run out | If it happens |
| The approve route cannot tell a click from a script holding the visitor's cookie; it guards against the agent | Accepted for a sandbox |
| Runs live in one process and are lost on restart | Later |
| The real ElevenLabs path is only checked by hand; tests use a mock | Manual check (voice-setup.md) |
| Evaluation recording has no authentication; production refuses to start with it on | Local use only |
| Fixtures test the scorer only; no live evaluation has been recorded yet | Manual check |
| Two hand-tuned scenarios; an agent could learn them | Later |
| Logs reach the model as tool output; only the prompt says they are untrusted (one eval case) | Later |
| Screenshot baselines exist for Windows only; CI skips those specs | Later |
