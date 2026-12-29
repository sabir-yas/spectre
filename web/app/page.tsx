"use client";
import { useEffect, useRef } from "react";
import { ConversationProvider } from "@elevenlabs/react";
import { approvalMarkers, Charts, poolMarkers } from "../components/Charts";
import { Evidence } from "../components/Evidence";
import { Graph } from "../components/Graph";
import { Icon } from "../components/icons";
import { IncidentHeader, Metrics, Stale, Summary } from "../components/Incident";
import { Approval } from "../components/Approval";
import { Nav, Topbar } from "../components/Shell";
import { VoiceRail } from "../components/VoiceRail";
import { useDemo } from "../lib/demo";
import { useFeed } from "../lib/feed";
import { useIncident } from "../lib/incident";
import { useUi, type View } from "../lib/ui";
import { createTools, statusUpdate, useVoice } from "../lib/voice";

export default function Page() {
  return <ConversationProvider><Console /></ConversationProvider>;
}

const VIEWS: View[] = ["overview", "evidence", "voice"];

function Console() {
  const incident = useIncident();
  const ui = useUi();
  const { run, error, pending, connection, attempt } = incident;
  const stale = Boolean(run) && connection === "reconnecting";
  const feed = useFeed();
  const host = {
    ref: incident.ref, refresh: incident.refresh, live: incident.live, propose: incident.propose,
    show: ui.show, setFilter: ui.setFilter, highlight: ui.highlight, begin: feed.begin,
  };
  const voice = useVoice(createTools(host, "voice"), (who, text) => feed.say(who, text, false, incident.ref.current?.tick));
  const busy = Boolean(pending);
  const work = useRef<HTMLElement>(null);

  // The button just used may have been disabled or removed; don't strand keyboard users on <body>.
  useEffect(() => {
    if (!busy && document.activeElement === document.body) work.current?.focus();
  }, [busy, run?.phase]);

  useEffect(() => {
    if (run) voice.tell(statusUpdate(run));
  }, [run?.id, run?.phase, voice.status]);

  async function freshRun() {
    if (!(await incident.start())) return false;
    ui.reset();
    feed.clear();
    return true;
  }

  const demo = useDemo(createTools(host, "scripted"), { ref: incident.ref, live: incident.live, start: freshRun }, feed);
  const playing = demo.status === "running" || demo.status === "waiting";

  // Restarting by hand abandons the script; the script restarts through freshRun.
  const start = () => { demo.stop(); return freshRun(); };

  function toggleDemo() {
    if (playing) return demo.stop();
    voice.stop(); // scripted and live never run together
    feed.clear();
    demo.start();
  }

  const session = voice.status === "connected" || voice.status === "connecting";
  async function toggleVoice() {
    if (!session && !incident.ref.current && !(await start())) return; // the agent needs an incident to talk about
    demo.stop();
    voice.toggle();
  }

  function decide(decision: "approve" | "cancel", id: string) {
    incident.decide(decision, id).then(done => {
      if (done && decision === "approve") feed.note("Rollback approved by click", incident.ref.current!.tick);
    });
  }

  // Error rate changes every tick while recovering, so it is left out then to avoid chatter.
  const announcement = pending ? `${pending}…` : !run ? ""
    : connection === "reconnecting" ? "Live updates interrupted, reconnecting"
    : `payments ${run.phase}${run.phase === "recovering" ? "" : `, ${run.errors}% errors`}${
      run.phase === "pending" ? ". Rollback awaiting your approval" : ""}${run.paused ? ". Simulation paused" : ""}`;
  const restartBlocked = busy || session;

  return <div className={`app ${stale ? "stale" : ""}`} data-view={ui.view}>
    <Topbar run={run} connection={connection} busy={busy} onPause={incident.togglePause} />
    <Nav current={ui.view === "overview" ? "overview" : ui.tab}
      onSelect={target => target === "overview" ? ui.setView("overview") : ui.show(target)} />
    <main className="work" ref={work} tabIndex={-1} aria-label="Incident" aria-busy={busy}>
      <p role="status" className="sr-only">{announcement}</p>
      {error && <p role="alert" className="alert"><Icon name="alert" />{error}</p>}
      {!run ? <div className="hero">
        <h1>Payment failures, live</h1>
        <p>A synthetic incident in a local sandbox. Investigate it by voice or by hand; only you can approve the fix.</p>
        <div className="actions">
          <button className="btn primary" disabled={busy} onClick={start}>Start simulation</button>
          <button className="btn" disabled={busy} onClick={toggleDemo}>Watch the guided demo</button>
        </div>
      </div> : <>
        <IncidentHeader run={run}>
          <button className="btn" disabled={restartBlocked} onClick={start} aria-label="Restart simulation">
            Restart<span className="word"> simulation</span></button>
        </IncidentHeader>
        <div className="mobiletabs" role="group" aria-label="View">
          {VIEWS.map(view => <button key={view} aria-pressed={ui.view === view}
            onClick={() => ui.setView(view)}>{view[0].toUpperCase() + view.slice(1)}</button>)}
        </div>
        {stale && <Stale run={run} attempt={attempt} />}
        <Summary run={run} disabled={restartBlocked} onRestart={start} />
        <Metrics run={run} />
        <div className="middle">
          <section className="panel chartpanel" aria-label="Telemetry">
            <header><h2>Telemetry</h2><span className="faint mono">last 8 min</span>
              <span className="legend">
                <span><i style={{ ["--c" as string]: "var(--series-payments)" }} />payments</span>
                <span><i style={{ ["--c" as string]: "var(--series-gateway)" }} />api-gateway</span>
              </span></header>
            <Charts history={run.history} tick={run.tick} markers={[...poolMarkers(run.history), ...approvalMarkers(run)]}
              cursor={ui.cursor} onCursor={ui.setCursor} />
          </section>
          <section className="panel graphpanel" aria-label="Dependencies">
            <header><h2>Dependencies</h2><span className="legend">↓ requests · ↑ failures</span></header>
            <Graph run={run} ui={ui} />
          </section>
        </div>
        <Evidence run={run} ui={ui} />
      </>}
    </main>
    <VoiceRail voice={voice} demo={demo.status} items={feed.items} busy={busy} onVoice={toggleVoice} onDemo={toggleDemo}>
      {run && <Approval run={run} busy={busy} stale={stale} focused={ui.focus === "approval"} onPropose={() => incident.propose()} onDecide={decide} />}
    </VoiceRail>
  </div>;
}
