# Repository guidance

For people and coding assistants. See [README.md](README.md) to run the project and
[docs/decisions.md](docs/decisions.md) for why it is built this way.

## Layout
- `api/sim` is the pure simulation, `api/store.py` owns runs, `api/main.py` is transport and who may do what.
- `api/ledger.py` holds voice quotas and invitations (SQLite); `api/voice.py` issues tokens within them.
- `deploy/`, `Dockerfile`, `compose*.yaml` and `infra/lightsail` are production: see `docs/deployment.md`.
- `api/eval` holds evaluation cases and ground truth. Simulation, store and stream code never import it.
- `web/app/page.tsx` composes `web/components`; `web/lib` holds the API adapter, run state, the voice
  client tools and the scripted demo.

## Commands
- `npm test --prefix web`: type drift, TypeScript, pytest and Playwright.
- `npm run types --prefix web`: regenerate API types after changing a model.
- `python -m api.test_previews`: regenerate the incident previews after changing the simulation.
- `web/AGENTS.md` (written by `next dev`) points to the bundled Next.js docs; read them before Next work.

## Constraints
- Never expose approve, cancel or execute as an agent tool.
- Keep synthetic data labelled and keep the app usable without a voice account.
- Do not weaken a safety or regression test to make a change pass.
- Tests must not start paid voice sessions.
- Voice limits fail closed. The browser's word never frees time or grants access.
- Every route that reads or changes a run checks its owner.
- Quote only measured figures, with how they were measured.
- `evals/` holds recorded speech. It is ignored by Git and must stay that way.
