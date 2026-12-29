# Engineering follow-ups

| Item | Why | When |
| --- | --- | --- |
| Stop a clock tick over 100 runs stalling the event loop (p95 45 ms, max 390 ms) | Blocks every socket and request | Before public hosting |
| Verify action origin on the server | `origin` is claimed by the client; it labels actions and must never grant anything | Before public hosting |
| Keep every safety and regression test; change one only with a stated reason | Approval rules and ordering must survive later work | Always |
| Validate the real ElevenLabs integration with docs/voice-setup.md, including the new tool parameters | Only the mock has been exercised; uses credits, so run by hand | Before showing the demo |
| Listen to the live waveform and state changes on a real call | Audio levels and SDK mode changes cannot be tested offline | With the check above |
| Generate Linux screenshot baselines | Current ones are Windows only | With CI |
| Record live evaluation cases with the `m3-1` prompt and review them | No live result exists yet | Before quoting any reliability figure |
| Keep `SPECTRE_EVAL` off anywhere shared, or add authentication | The endpoints expose transcripts and ground truth | Before public hosting |
| Choose a license; decide whether `CLAUDE.md` stays in the repository | Both are the owner's call | Before making the repository public |
| `api/eval/fixtures.py` quotes a few lines from a real voice session | They become public with the repository | Before making the repository public |
| CI has only been run locally from a fresh clone, on Windows | The Linux run is unproven until the first push | First push |
| Add a README screenshot after the design refinement | The interface is about to change | After Milestone 4.5 |
