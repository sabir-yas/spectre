"use client";
import { useEffect, useRef } from "react";
import { ConversationProvider } from "@elevenlabs/react";
import { useIncident } from "../lib/incident";
import { createTools, useVoice } from "../lib/voice";

export default function Page() {
  return <ConversationProvider><Console /></ConversationProvider>;
}

function Console() {
  const incident = useIncident();
  const { run, view, show, error, pending } = incident;
  const voice = useVoice(createTools(incident), incident.setError);
  const busy = Boolean(pending);
  const panel = useRef<HTMLElement>(null);

  // The button just used may have been disabled or removed; don't strand keyboard users on <body>.
  useEffect(() => {
    if (!busy && document.activeElement === document.body) panel.current?.focus();
  }, [busy, run?.phase]);

  const announcement = pending ? `${pending}…`
    : run ? `payments ${run.phase}, ${run.errors}% errors${run.phase === "pending" ? ". Rollback awaiting your approval" : ""}` : "";

  return <main>
    <header><strong>◈ &nbsp; SPECTRE</strong><small>LOCAL SANDBOX · SYNTHETIC DATA</small></header>
    <section><small>INCIDENT LAB &nbsp; / &nbsp; 01</small>
      <h1>Payment failures</h1>
      <p>Investigate a spike in failed charges after a deployment.</p>
      <button disabled={busy || voice.status === "connected" || voice.status === "connecting"} onClick={incident.start}>
        {run ? "Restart simulation" : "Start simulation"} ↗</button>
    </section>
    <p role="status" className={pending ? "status" : "sr-only"}>{announcement}</p>
    {error && <p role="alert">{error}</p>}
    {run && <>
      <article ref={panel} tabIndex={-1} aria-label="Incident" aria-busy={busy}>
        <header><strong>payments · v{run.version}</strong><small>{run.phase.toUpperCase()}</small></header>
        <h2>{run.errors}% <span>HTTP 503</span></h2>
        {run.events.map((event, i) => <p key={i}>{event}</p>)}
      </article>
      <article aria-label="Evidence and actions">
        <button aria-pressed={view === "logs"} onClick={() => show("logs")}>Incident logs</button>
        <button aria-pressed={view === "diff"} onClick={() => show("diff")}>Deploy diff</button>
        <pre>{view === "logs" ? run.logs.join("\n") : run.diff}</pre>
        {run.phase === "pending" && run.proposal_id ? <>
          <p>Restore payments to v2.3.1 in this simulation?</p>
          <button disabled={busy} onClick={() => incident.decide("approve", run.proposal_id!)}>Approve rollback</button>
          <button disabled={busy} onClick={() => incident.decide("cancel", run.proposal_id!)}>Cancel</button>
        </> : run.phase === "degraded" && <button disabled={busy} onClick={incident.propose}>Propose rollback</button>}
      </article>
      {voice.available
        ? <button disabled={busy || voice.status === "connecting"} onClick={voice.toggle}>
            {voice.status === "connected" ? "End call" : "Talk to Spectre"} · {voice.status}</button>
        : <p>Manual mode · Voice is optional</p>}
    </>}
  </main>;
}
