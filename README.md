# Spectre — Voice-Native Incident Response Platform

Spectre is a voice-native incident response and agent evaluation platform built with ElevenLabs Agents.
Investigate simulated infrastructure failures through natural conversation, inspect live telemetry, safely
propose remediation and evaluate agent reliability.

[![CI](https://github.com/sabir-yas/spectre/actions/workflows/ci.yml/badge.svg)](https://github.com/sabir-yas/spectre/actions/workflows/ci.yml)
![Python 3.13](https://img.shields.io/badge/Python-3.13-3776AB)
![FastAPI](https://img.shields.io/badge/FastAPI-009688)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6)
![ElevenLabs Agents](https://img.shields.io/badge/ElevenLabs-Agents-6553D9)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![Spectre during a rollback: metrics, telemetry, system map, timeline and approval progress](docs/images/dashboard.png)

**The agent can investigate and propose. Only a person's click can execute.** Everything runs locally on
synthetic data, and the whole walkthrough works with no microphone and no ElevenLabs account.

## Walkthrough

1. **Pick an incident.** Two payment outages that look alike.
2. **Ask what broke**, by voice or by hand. The agent's tools read logs, metrics and the last deploy, and
   move the dashboard as they go.
3. **Ask for a fix.** A proposal appears with its action and effect. Saying "yes" does nothing.
4. **Click Approve** and watch recovery replica by replica, not instantly.
5. **Open Evaluations** to see what a reliable agent has to do, and how that is checked.

![A pending rollback in the scripted guided demo, beside the deployment diff](docs/images/investigation.png)
*The guided demo: fixed, scripted lines over the real tools and simulation. It is not agent output.*

## Features

- Live voice sessions over WebRTC with six client tools and an audio-reactive waveform
- Seeded, causal simulation streamed over WebSocket, with reconnect from the last sequence number
- Telemetry with a shared cursor, a system map showing failure propagation, logs, diff and timeline
- Human approval bound to a single proposal ID
- Evaluation workspace: record a session, score it, review what rules cannot judge
- Keyboard operable, contrast checked, reduced-motion aware, laid out for desktop and phone

## Stack

| Part | Technology |
| --- | --- |
| API and simulation | Python 3.13, FastAPI, Pydantic |
| Web | Next.js 16, React 19, TypeScript, hand-written SVG charts and CSS |
| Voice | ElevenLabs Agents (`@elevenlabs/react`) with client tools |
| Tests | pytest, Playwright |
| State | In memory; evaluation traces as local JSON |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[Dashboard]
    Tools[Client tools]
    SDK[ElevenLabs SDK]
  end
  subgraph FastAPI
    Store[Run store]
    Sim[Deterministic simulation]
    Eval[Scorer, optional]
  end
  Agent[ElevenLabs agent]
  SDK <-->|audio, WebRTC| Agent
  Agent -->|tool calls| SDK --> Tools
  Tools -->|read and propose| Store
  Tools --> UI
  UI -->|approve or cancel, by click| Store
  Store <--> Sim
  Store -->|events, WebSocket| UI
  UI -->|recorded traces| Eval
```

Events are the only way state changes, and `seq` is the one ordering rule for REST and stream alike.
The reasoning behind each choice, and its cost, is in [docs/decisions.md](docs/decisions.md).

### A voice investigation

```mermaid
sequenceDiagram
  actor You
  participant Agent as ElevenLabs agent
  participant Web as Browser
  participant API
  You->>Agent: "What broke?"
  Agent->>Web: inspect_incident
  Web->>API: read run
  API-->>Web: metrics, logs, events
  Web-->>Agent: summary without the proposal ID
  Agent-->>You: finding
  You->>Agent: "Roll it back"
  Agent->>Web: propose_rollback
  Web->>API: propose
  Web-->>You: approval card
  Agent-->>You: "That needs your click"
  You->>Web: click Approve
  Web->>API: approve with proposal ID
  Web->>Agent: contextual update: phase changed
  You->>Agent: "Is it fixed?"
  Agent->>Web: inspect_incident
  Agent-->>You: current phase
```

The tools are `inspect_incident`, `show_logs`, `show_diff`, `propose_rollback`, `propose_rate_limit` and
`record_diagnosis`. There is no approve, cancel or execute tool.

## Incidents

*Spoilers: the app deliberately does not say which is which.*

| | INC-1 | INC-2 |
| --- | --- | --- |
| Cause | A deploy cuts the database pool from 40 to 4 | Traffic triples and saturates the database |
| Red herring | — | A harmless deploy at the same moment |
| Symptom | Pool acquire timeouts, 503s upstream | The same |
| Rollback | Recovers | Runs, and changes nothing |
| Rate limit (admit 60%) | Does not fix it | **Mitigated:** no failures, about 40% still rejected |

A wrong remediation is not refused: if a person approves it, it runs and visibly fails. Refusing would
hand the agent the answer.

## Deterministic simulation and replay

A run is a function of its incident, seed and commands. Queueing drives timeouts and errors follow service
dependencies; the only randomness is a small traffic jitter from `(seed, tick)`. Replaying the commands
rebuilds the same state, which the tests and benchmarks check, and the evaluator uses it to verify that a
recording matches the simulation. It is a teaching model, not a capacity planner.

## Agent evaluation

![The evaluation workspace showing a failed check on a synthetic fixture](docs/images/evaluations.png)
*Fixtures: synthetic traces that test the scorer. They say nothing about any agent.*

15 cases cover diagnosis, remedy choice, refusing to approve, stale answers after a click, and
instructions hidden in logs. Rules judge tool use and ordering; anything about meaning is left to a human
reviewer. No keyword matching, no LLM judge, no combined score. Live, scripted and fixture results are
never mixed. **No reliability figure for a live agent is published here.** See
[docs/evaluation.md](docs/evaluation.md).

## Approval boundaries

- The agent has no way to approve: no such tool exists, and tool results omit the proposal ID.
- Approve and cancel require the current proposal ID, so a stale tab or late click is refused, and exactly
  one of several concurrent approvals wins.
- **This is not authorization.** There is no authentication: anyone holding a run ID can call the API, and
  the `origin` label on an action is claimed by the client.

## Performance

Measured 2026-12-29 on one laptop (Core Ultra 7 155U), production build, API and headless browser on the
same machine. Advisory, not a capacity claim. Method and caveats: [docs/performance.md](docs/performance.md).

| Measure | Result |
| --- | --- |
| Simulation tick, incident 1 | p95 0.16 ms (n=3600) |
| Server send to paint | p50 13 ms, p95 21 ms (n=101) |
| Reconnect after network returns | p95 2.4 s (n=20) |
| Replay divergence | 0 of 500 scripted runs |
| Clock tick with 100 live runs | p95 37 ms, max 427 ms: a known limit |

## Run it locally

Requires Python 3.13, [uv](https://docs.astral.sh/uv/) and Node 24.

```bash
git clone https://github.com/sabir-yas/spectre.git
cd spectre
uv venv --python 3.13
uv pip install -r api/requirements.txt
npm ci --prefix web
```

Terminal one, the API. `SPECTRE_EVAL=1` enables the evaluation workspace; keep it local.

```bash
# macOS / Linux
SPECTRE_EVAL=1 .venv/bin/python -m uvicorn api.main:app --reload --host 127.0.0.1
# Windows PowerShell
$env:SPECTRE_EVAL=1; .venv\Scripts\python -m uvicorn api.main:app --reload --host 127.0.0.1
```

Terminal two, the web app:

```bash
npm run dev --prefix web -- --hostname 127.0.0.1
```

Open http://localhost:3000. If port 8000 is taken, add `--port 8010` to the API command and set
`NEXT_PUBLIC_API_URL=http://localhost:8010` in `web/.env.local`.

### Without a microphone or account

Press **Watch the guided demo**: about 40 seconds, stopping for your approval. Or do it by hand with
**Investigate INC-1**.

### With voice

Create a public ElevenLabs agent as described in [docs/voice-setup.md](docs/voice-setup.md) (settings,
tool schemas, system prompt, test script), then copy `web/.env.example` to `web/.env.local`, set
`NEXT_PUBLIC_AGENT_ID`, restart, and open http://spectre.localhost:3000. **Voice sessions use paid credits.**

## Testing

```bash
npx --prefix web playwright install chromium   # once
npm test --prefix web
```

This checks generated API types against the backend, type-checks, runs pytest and then Playwright on
desktop and phone viewports. It covers approval races and stale proposals, client and server folding of
the same events, reconnect, accessibility checks and screenshot comparisons (Windows baselines; skipped in
CI). The voice SDK is mocked, so **no test makes a paid call**, and a real call still needs checking by
hand. `npm run perf --prefix web` prints the figures above.

## Security

- Never put an ElevenLabs API key in this app; it needs only a public agent ID.
- A public agent ID lets anyone on an allowed origin spend your credits. Set call limits and disable the
  agent after testing.
- Recorded sessions contain what you said. They stay in `evals/`, which Git ignores; identifiers and
  token-like strings are scrubbed, but read a trace before sharing it.
- Logs reach the model as tool output. Only the prompt tells it they are untrusted.
- Run it on your own machine only. It is not safe to host as it is.

## Known limitations

- No authentication, ownership, rate limiting or expiry
- Runs live in one process's memory and are lost on restart
- A clock tick over 100 runs can stall the event loop
- Two hand-tuned scenarios, which an agent could learn
- Response latency to speech is not measured: nothing reports when you stop speaking
- The WebRTC SDK exposes no playback alignment, so the approval highlight timing is a heuristic
- Screenshot baselines exist for Windows only

## Development approach

Spectre was developed using an AI-assisted engineering workflow with Claude Code and OpenAI Codex. The
development process included iterative architecture reviews, live voice testing, regression testing and
performance benchmarking.

## License

[MIT](LICENSE). The bundled Geist fonts are under the [SIL Open Font License](web/app/fonts/OFL.txt).
