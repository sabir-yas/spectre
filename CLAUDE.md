# Repository guidance

For people and coding assistants. See [README.md](README.md) to run the project and
[docs/decisions.md](docs/decisions.md) for why it is built this way.

## Layout
- `api/sim` is the pure simulation, `api/store.py` owns state, `api/main.py` is transport only.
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
- Quote only measured figures, with how they were measured.
- `evals/` holds recorded speech. It is ignored by Git and must stay that way.
