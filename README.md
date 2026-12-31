# Spectre — Voice-Native Incident Response Platform

Spectre is a voice-native incident response and agent evaluation platform built with ElevenLabs Agents.
Investigate simulated infrastructure failures through natural conversation, inspect live telemetry, safely
propose remediation and evaluate agent reliability.

## ▶ [Try the live demo](https://spectre-yaseer.belgiumcentral.cloudapp.azure.com)

**[Watch the 3-minute video](https://youtu.be/WSHn__gZpNE)**

The guided demo, both incidents and the evaluation examples need no account and no microphone. Live voice there is
by invitation.

[![CI](https://github.com/sabir-yas/spectre/actions/workflows/ci.yml/badge.svg)](https://github.com/sabir-yas/spectre/actions/workflows/ci.yml)
![Python 3.13](https://img.shields.io/badge/Python-3.13-3776AB)
![FastAPI](https://img.shields.io/badge/FastAPI-009688)
![Next.js 16](https://img.shields.io/badge/Next.js-16-000000)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6)
![ElevenLabs Agents](https://img.shields.io/badge/ElevenLabs-Agents-6553D9)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

![Spectre during a rollback: metrics, telemetry, system map, timeline and approval progress](docs/images/dashboard.png)

**The agent can investigate and propose. Only a person's click can execute.** Everything runs on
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
| State | Runs in memory; quotas and invitations in SQLite; evaluation traces as local JSON |
| Production | Docker Compose and Caddy on one Azure VM, from Terraform; an AWS Lightsail alternative (not deployed) |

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
- A run answers only to the browser that started it (a signed, `SameSite=Strict` cookie), so knowing its ID
  is not enough.
- There are no accounts, and the `origin` label on an action is claimed by the client: approval protects the
  sandbox against the agent, not against its own visitor.

## Performance

Measured 2026-12-29 on one laptop (Core Ultra 7 155U). Advisory, not a capacity claim. Method and caveats:
[docs/performance.md](docs/performance.md).

| Measure | Result |
| --- | --- |
| Simulation tick, incident 1 | p95 0.21 ms (n=3600) |
| Server send to paint | p50 19 ms, p95 32 ms (n=100) |
| Reconnect after network returns | p95 2.6 s (n=20) |
| Replay divergence | 0 of 500 scripted runs |
| 50 watched runs for 10 minutes, production containers | 0 failures, peak memory 201 MiB API, 87 MiB proxy |
| 50 watched runs for 45 s, API limited to 0.2 CPU | 0 failures, update gap p95 565 ms of 400 ms |

## Run it locally

With Docker, the production build, and nothing to sign up for:

```bash
git clone https://github.com/sabir-yas/spectre.git
cd spectre
docker compose up --build      # http://localhost:8088
```

For development, or to use the evaluation workspace:

Requires Python 3.13, [uv](https://docs.astral.sh/uv/) and Node 24. From the clone:

```bash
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

That direct public agent works only in `next dev`. A built site gets voice only from the server, which
issues short-lived tokens within a budget: see [Live voice](docs/deployment.md#live-voice).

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

## Security and hosting

[docs/deployment-azure.md](docs/deployment-azure.md) is how the live demo is run;
[docs/deployment.md](docs/deployment.md) covers limits, what can still cost money and the AWS alternative.
In short:

- Visitors need no account. Runs are owned, bounded and expire; writes are origin-checked and rate limited.
- Live voice is off by default. When on, the API key stays on the server, time is reserved before a token is
  issued, and monthly limits are kept per pool and in total. Recruiters get revocable invitation links.
- Production serves only the curated synthetic evaluation examples. Recording and review are local, need
  `SPECTRE_EVAL=1`, and have no authentication: never expose them.
- Logs reach the model as tool output. Only the prompt tells it they are untrusted.

## Known limitations

- The live demo is one small server, with live voice by invitation only. The structured voice tests were run from a
  local machine; [what passed and what was not run](docs/phase-b.md#live-test-record)
- Public voice stays closed until the remaining checks against the voice provider have been run
- Voice time and run capacity are shared and finite, so either can run out
- Runs live in one process's memory and are lost on restart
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
