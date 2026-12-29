# Milestone 4.5: two design directions

Open `a.html` or `b.html` in a browser; no server needed. The dashed bar (prototype only) switches
screens and voice states and jumps between directions. Screenshots of five screens at 1920x1080,
1440x900, 1280x800 and 390x844 are in `shots/` (not committed): `<direction>-<screen>-<width>.png`.
Rebuild with `uv run --no-project python design/m45/make_data.py`, then `node design/m45/shoot.mjs`.

Telemetry, logs and timelines come from the real simulation; evaluation rows come from the fixtures.
Transcript lines are sample text, the waveform is decorative movement, and the INC-2 card and guided demo
both open the INC-1 screens. No recorded sessions are read. Production code is unchanged.

## Shared by both
216 px sidebar collapsing to 64 px with tooltips, 21 px icons on one 1.6 stroke, 42 px rows, 54 px header.
Geist and Geist Mono. A new mark: a signal that fades, the trace of something that passed. Voice is flat
and still until a session opens. Only real destinations are listed; incident controls appear only while
one is running. The two incidents are described by symptoms only, never cause or fix.

## A: developer workspace
Charcoal, restrained violet. A reading column (metrics, telemetry, request path, evidence) with the
assistant docked beside it. The launch screen is two incident cards, the demo and evaluations.

- **Strengths:** immediately legible; the conversation has room, so tool calls and approval read in
  order; degrades cleanly to a phone; closest to today's structure, so least risky to build.
- **Trade-offs:** the most familiar look, which could read as "another Linear-style app"; the request
  path and logs fall below the fold at 1280x800; large screens still leave space under the launch list.

## B: mission control
Ink and signal blue, square edges. The system map is the centre, four signals share a time axis on the
right, and voice is a command deck along the bottom where approval appears.

- **Strengths:** distinctive; failure propagation is obvious; correlating signals is easy; voice looks
  like the centre of the product.
- **Trade-offs:** the deck costs about 180 px of height and shows only the last two turns; approval and
  transcript compete there; denser for a first-time visitor; the phone layout hides most of the voice
  experience; the launch screen is sparse on large monitors.

## Recommendation
Build **A**, and take two things from **B**: the system map with per-service sparklines and the
horizontal timeline. A serves a reviewer with 90 seconds better and gives the transcript, which is the
evidence of what the agent did, the room it needs. B is the better poster and the harder product to use.
