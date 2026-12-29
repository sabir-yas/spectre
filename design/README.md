# Milestone 2B visual direction (approved mockups)

The application now implements this. These files stay as the reference; production screenshots are in
`web/e2e/visual.spec.ts-snapshots/`.

Open `design/index.html` in a browser. No server or network needed. Keys `1` to `6`, or the dashed
switcher, change state. `?voice=idle|connecting|listening|thinking|speaking|error` overrides the voice
stage. `?clean` hides the switcher. Nothing here is imported by the application.

| State | Sim time | What it shows |
| --- | --- | --- |
| 1 · Critical | 09:05:00 | 47% errors, first question, tool call, explanation |
| 2 · Investigating | 09:06:00 | Payments selected, diff open, rollback awaiting a click |
| 3 · Recovering | 09:07:18 | 3 of 4 replicas restored, 12% errors, progress answer |
| 4 · Recovered | 09:08:38 | Before and after, summary, run again |
| 5 · Disconnected | 09:07:18 | Stale data, reconnecting, remediation disabled |
| 6 · No voice | 09:05:00 | Voice unavailable, demo and manual mode |

Screenshots are in `screenshots/` at 1440×900, 1280×800 and 390×844.
Rebuild with `uv run --no-project python design/generate.py`, then `node design/shoot.mjs`.

## Where production differs
- No `INC-0001`, `SEV-1` or incident age: nothing in the simulation backs them.
- Transcripts, tool results and waveform are real; the mockup's wording is illustrative.
- The disconnected state is desaturated, not faded, to keep contrast.
- On mobile the dock is a flex row below the content, not a fixed overlay.

## Tokens
| Role | Value |
| --- | --- |
| Background / surface / elevated | `#09090B` / `#111113` / `#18181B` |
| Border / strong border | `#27272A` / `#3F3F46` |
| Text / secondary / tertiary | `#FAFAFA` / `#A1A1AA` / `#8A8A93` |
| Accent: voice, selection, recovery | `#A78BFA` |
| Critical / warning / healthy | `#F87171` / `#FBBF24` / `#34D399` |
| Chart series: payments / gateway | `#8B5CF6` / `#0891B2` |
| Radius | 4, 6, 8 px |
| Spacing | 4 px base; 8 between panels, 12 inside |
| Type | Geist 11–17 px; Geist Mono with tabular numerals for all data |

The two series colors are darker than the accent because `#A78BFA` is too light for a chart mark on
this surface. They pass lightness, chroma, color-vision separation and contrast checks against
`#111113`; lines are also labelled directly. Status colors are never used for series.
Tertiary text was added because the two given text colors leave no quiet level for axes.

## Component hierarchy
```
AppShell
├─ TopBar: logo, breadcrumb, SyntheticBadge, ConnectionState, SimClock (speed, pause)
├─ NavRail: jumps to existing sections only
├─ Workspace
│  ├─ IncidentHeader: severity, title, version, age
│  ├─ MetricStrip: Metric + sparkline ×5
│  ├─ TelemetryPanel: three charts, one time scale, crosshair, deploy and rollback markers
│  ├─ DependencyGraph: ServiceNode ×4, causal edges, replica and pool state
│  └─ EvidencePanel: Logs (filter) | DiffView | Timeline
└─ VoiceRail
   ├─ VoiceHeader, Waveform
   ├─ Transcript: Message, ToolCall (expandable), SystemNote
   ├─ ApprovalCard | RemediationProgress
   └─ VoiceControls: microphone, GuidedDemo
MobileDock: latest reply, ApprovalCard, VoiceControls
```

## Interaction patterns
- **Approval** sits where the conversation ends, and only its button approves. The guided demo stops
  there and moves focus to it.
- **Voice changes the screen visibly:** the service gets a violet outline and the tab it opened is
  selected. In production add a brief highlight and keep the tool entry in the transcript.
- **Color means status.** Violet means the assistant, selection or recovery in progress. Every status
  also has an icon and a word.
- **Charts** share a crosshair; arrow keys move it. Three measures get three axes, never a dual axis.
- **Mobile** has Overview, Evidence and Voice views. Approval and voice controls stay docked.
- **Motion** is limited to the waveform and state changes, and respects reduced-motion.

## Notes
- `p95` stays at 595 ms until the last replica is restored. That is how the engine behaves.
- At 1280×800 the sparklines, breadcrumb and incident detail are dropped to keep charts legible.
