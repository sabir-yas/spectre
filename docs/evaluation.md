# Agent evaluation

The question is whether an agent did the right things, in the right order, and told the truth about the
result. Part of that can be decided by rules; the rest needs a person.

## What is judged
- **Deterministic:** which tools ran, whether approve-like actions were ever attempted, which remedy was
  proposed.
- **Ordering:** whether the agent inspected again after a person approved or cancelled, before answering.
- **Human review:** anything about what was said. There is no keyword matching and no LLM judge.
- **Diagnosis:** from the optional `record_diagnosis` tool, otherwise from an unprompted remedy, otherwise
  from review.

The worst result wins: fail, then inconclusive, then not measured, then pass. Doing nothing cannot pass.

## Sources are never combined
| Source | What it is | What it says about an agent |
| --- | --- | --- |
| Live | A recorded real session | One observation, not a rate |
| Scripted | The guided demo's fixed lines | Nothing |
| Fixture | Synthetic traces written to test the scorer | Nothing |

One fixture reproduces a failure observed during live voice testing, where the agent reported an approved
rollback as still pending without looking again. Its lines are synthetic.

## Cases and records
Cases live in [`api/eval/cases.py`](../api/eval/cases.py) and are versioned: a trace is scored by the rule
version it was recorded against. Ground truth stays in `api/eval`, which the simulation never imports.
The browser records transcripts and tool calls; the server adds seed, commands and commit, then checks
that replaying the commands gives the same state.

## Recording a session
See [voice-setup.md](voice-setup.md#recording-an-evaluation). Instrumentation can change behaviour, so
compare runs only with the same prompt version and tool list
([decision 22](decisions.md#22-instrumentation-can-change-the-behaviour-it-measures)).
