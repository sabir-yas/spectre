# Spectre
Voice-assisted incident response lab. All telemetry and remediation are synthetic.
The demo uses a single FastAPI process with in-memory runs and a Next.js client.
A seeded simulation streams to the page over a WebSocket, at 5x speed by default (`SPECTRE_SPEED`).
Restarting the API clears all runs. Keep both services local.

## Run on Windows
Use Python 3.13, uv and Node 24 with npm. From the project root, install once.

    uv venv --python 3.13
    uv pip install -r api/requirements.txt
    npm ci --prefix web

Terminal one, from root

    .venv\Scripts\python -m uvicorn api.main:app --reload --host 127.0.0.1

Terminal two, from root

    npm run dev --prefix web -- --hostname 127.0.0.1

Visit http://localhost:3000, or http://spectre.localhost:3000 for live voice. The API accepts both origins.
If something else holds port 8000 (Docker often does), add `--port 8001` to the uvicorn command and
set `NEXT_PUBLIC_API_URL=http://localhost:8001` in web/.env.local.
**No microphone, no account:** press **Watch the guided demo** on the Incidents screen. It investigates with the same tools a
voice agent would use, stops for your approval, then follows the recovery. About 40 seconds.

By hand: choose **Investigate INC-1**, compare the deploy diff with the logs, propose a rollback, cancel it,
then propose and approve. Over about 20 seconds the error rate falls from 47% to zero as replicas roll
back. You can pause and resume, click a service on the system map to filter its logs, and click a
timeline entry to move the chart cursor. The sidebar collapses.

## Optional voice demo
Create a disposable public ElevenLabs agent following docs/voice-setup.md (settings, the six client
tool schemas, system prompt and test script). Copy web/.env.example to web/.env.local, set
NEXT_PUBLIC_AGENT_ID and restart Next.js. Never put an API key in the browser. Voice sessions use
credits. End the call after testing and disable the disposable agent when finished.
Without an agent ID the voice panel says so, and everything else works.

## Checks
Once, after installing

    npx --prefix web playwright install chromium

The full offline suite (type drift, TypeScript, pytest, Playwright on desktop and mobile viewports)

    npm test --prefix web

`npm run perf --prefix web` prints advisory performance figures (docs/performance.md).
It builds the app and starts its own API on 8100 and web on 3100. No agent, microphone or credits.
The voice boundary is mocked, so a live call still needs checking by hand.
Screenshot baselines in web/e2e/visual.spec.ts-snapshots are per operating system; after an intended
visual change run `npx playwright test visual --project=desktop --update-snapshots` from web/.
After changing API models, run `npm run types --prefix web`.
CI runs the same suite on Linux without the screenshot specs (.github/workflows/ci.yml). Performance
figures are never a CI gate.

## Two incidents and agent evaluation
**INC-1** is a bad deploy and **INC-2** a traffic surge. They fail alike, and the incident list does not say which
is which. Its previews come from web/lib/previews.json (`python -m api.test_previews` rewrites it).
The wrong fix runs if you approve it, and does not help. The guided demo plays incident 1.

With `SPECTRE_EVAL=1` set on the API, http://localhost:3000/evals shows 15 evaluation cases, records live
sessions and scores them. The fixtures shown there test the scorer; they say nothing about any agent.

See docs/decisions.md for design decisions and known weaknesses, and CLAUDE.md for the roadmap.
