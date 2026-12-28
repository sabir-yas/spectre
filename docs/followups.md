# Engineering follow-ups

| Item | Why | When |
| --- | --- | --- |
| Record whether an action came from a manual click, the scripted demo or voice | Events all say `operator`, so timeline and replay cannot tell them apart. The value is client-reported: useful for display, never for authorization | With the Milestone 2B timeline |
| Stop a clock tick over 100 runs stalling the event loop (p95 32 ms, max 281 ms) | Blocks every socket and request | Before public hosting |
| Repeat the performance benchmarks on the finished dashboard | Paint timing was measured on a minimal page | End of Milestone 2B |
| Keep every safety and regression test; change one only with a stated reason | Approval rules and ordering must survive the redesign | Always |
| Validate the real ElevenLabs integration with docs/voice-setup.md | Only the mock has been exercised; uses credits, so run by hand | Before showing the demo |
