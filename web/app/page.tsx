"use client";
import { useEffect, useRef, useState } from "react";
import { ConversationProvider } from "@elevenlabs/react";
import { approvalMarkers, Charts, deployMarkers } from "../components/Charts";
import { Evidence, Timeline } from "../components/Evidence";
import { Graph } from "../components/Graph";
import { Icon } from "../components/icons";
import { Metrics, Stale, Summary } from "../components/Incident";
import { Launch } from "../components/Launch";
import { Approval } from "../components/Approval";
import { Sidebar, Topbar } from "../components/Shell";
import { RecordBar } from "../components/RecordBar";
import { VoiceRail } from "../components/VoiceRail";
import type { Incident } from "../lib/api";
import { useDemo } from "../lib/demo";
import { useFeed } from "../lib/feed";
import { useIncident } from "../lib/incident";
import { useRecorder } from "../lib/trace";
import { useSession } from "../lib/session";
import { useApprovalEmphasis } from "../lib/emphasis";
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
  const recorder = useRecorder(run, incident.ref);
  const access = useSession();
  const host = {
    ref: incident.ref, refresh: incident.refresh, live: incident.live, propose: incident.propose,
    show: ui.show, setFilter: ui.setFilter, highlight: ui.highlight, begin: feed.begin, record: recorder.tool,
  };
  const [heard, setHeard] = useState({ agent: 0, you: 0 });
  const voice = useVoice(createTools(host, "voice"), (who, text) => {
    // A silent turn arrives as "...", which is not the person speaking.
    if (/[\p{L}\p{N}]/u.test(text)) setHeard(n => ({ ...n, [who]: n[who] + 1 }));
    feed.say(who, text, false, incident.ref.current?.tick);
    recorder.said(who, text, false);
  }, name => recorder.tool(name, {}, "", true, 0), access);
  const waiting = useApprovalEmphasis(run, {
    connected: voice.status === "connected", speaking: voice.speaking, agent: heard.agent, user: heard.you,
  }, () => ui.highlight("approval"));
  useEffect(() => {
    if (voice.status === "connected") recorder.speech(voice.speaking);
  }, [voice.speaking, voice.status]);
  const busy = Boolean(pending);
  const work = useRef<HTMLElement>(null);

  // The button just used may have been disabled or removed; don't strand keyboard users on <body>.
  useEffect(() => {
    if (!busy && (run || error) && document.activeElement === document.body) work.current?.focus();
  }, [busy, run?.phase]);

  useEffect(() => {
    if (!run || voice.status !== "connected") return;
    voice.tell(statusUpdate(run));
    recorder.context(statusUpdate(run));
  }, [run?.id, run?.phase, voice.status]);

  const [chosen, setChosen] = useState<Incident>(1);

  async function freshRun(next: Incident = run?.incident ?? chosen) {
    if (!(await incident.start(next))) return false;
    setChosen(next);
    ui.reset();
    feed.clear();
    return true;
  }

  // The script only knows incident 1.
  const demo = useDemo(createTools(host, "scripted"), { ref: incident.ref, live: incident.live, start: () => freshRun(1) }, {
    ...feed,
    say: (who, text, scripted, tick) => { feed.say(who, text, scripted, tick); recorder.said(who, text, true); },
  });
  const playing = demo.status === "running" || demo.status === "waiting";

  // Restarting by hand abandons the script; the script restarts through freshRun.
  const start = (next?: Incident) => { demo.stop(); return freshRun(next); };

  function toggleDemo() {
    if (playing) return demo.stop();
    voice.stop(); // scripted and live never run together
    feed.clear();
    ui.setHome(false);
    demo.start();
  }

  const session = voice.status === "connected" || voice.status === "connecting";
  async function toggleVoice() {
    if (!session && !incident.ref.current && !(await start())) return; // the agent needs an incident to talk about
    demo.stop();
    if (!session) ui.setHome(false);
    voice.toggle();
  }

  function decide(decision: "approve" | "cancel", id: string) {
    incident.decide(decision, id).then(done => {
      if (done && decision === "approve") feed.note(
        `${incident.ref.current!.action === "rate_limit" ? "Rate limit" : "Rollback"} approved by click`, incident.ref.current!.tick);
    });
  }

  // Error rate changes every tick while recovering, so it is left out then to avoid chatter.
  const announcement = pending ? `${pending}…` : !run ? ""
    : connection === "reconnecting" ? "Live updates interrupted, reconnecting"
    : `payments ${run.phase}${run.phase === "recovering" ? "" : `, ${run.errors}% errors`}${
      run.phase === "pending" ? `. ${run.action === "rate_limit" ? "Rate limit" : "Rollback"} awaiting your approval` : ""}${run.paused ? ". Simulation paused" : ""}`;
  const restartBlocked = busy || session;
  const home = !run || ui.home;
  const demoLabel = playing ? "Stop demo" : demo.status === "done" ? "Replay the guided demo" : "Watch the guided demo";

  // Whatever the assistant just touched should be on screen.
  useEffect(() => {
    if (ui.focus) work.current?.querySelector(".agent-focus")?.scrollIntoView({ block: "nearest" });
  }, [ui.focus]);

  return <div className={`app ${stale ? "stale" : ""}`} data-view={home ? "launch" : ui.view}>
    <Sidebar current={home ? "incidents" : "run"} run={run} onHome={() => ui.setHome(true)} onRun={() => ui.setHome(false)} />
    <Topbar title={home ? "Incidents" : "Payment failures"} run={home ? undefined : run} connection={connection} busy={busy}
      blocked={restartBlocked} onPause={incident.togglePause} onRestart={() => start()} />
    <main className="work" ref={work} tabIndex={-1} aria-label="Incident" aria-busy={busy}>
      <p role="status" className="sr-only">{announcement}</p>
      {error && <p role="alert" className="alert"><Icon name="alert" />{error}</p>}
      <RecordBar recorder={recorder} onStart={async next => { voice.stop(); return (await start(next)) === true; }} />
      {home || !run
        ? <Launch busy={busy} blocked={restartBlocked} demo={demoLabel} invited={Boolean(access.info && access.info.role !== "public")}
          onInvestigate={start} onDemo={toggleDemo} />
        : <>
          <div className="mobiletabs" role="group" aria-label="View">
            {VIEWS.map(view => <button key={view} aria-pressed={ui.view === view}
              onClick={() => ui.setView(view)}>{view[0].toUpperCase() + view.slice(1)}</button>)}
          </div>
          {stale && <Stale run={run} attempt={attempt} />}
          <Summary run={run} disabled={restartBlocked} onRestart={() => start()} />
          <Metrics run={run} />
          <section className="panel telemetry" aria-label="Telemetry">
            <header><h2>Telemetry</h2><span className="faint">last 8 min</span>
              <span className="legend">
                <span><i style={{ ["--c" as string]: "var(--series-payments)" }} />payments</span>
                <span><i style={{ ["--c" as string]: "var(--series-gateway)" }} />api-gateway</span>
              </span></header>
            <Charts history={run.history} tick={run.tick} markers={[...deployMarkers(run), ...approvalMarkers(run)]}
              cursor={ui.cursor} onCursor={ui.setCursor} />
          </section>
          <section className="panel map" aria-label="Dependencies">
            <header><h2>System map</h2><span className="legend">requests → · failures ←</span></header>
            <Graph run={run} ui={ui} />
          </section>
          <Timeline run={run} ui={ui} />
          <Evidence run={run} ui={ui} />
        </>}
    </main>
    <VoiceRail voice={voice} info={access.info} demo={demo.status} items={feed.items} busy={busy} home={home} onVoice={toggleVoice} onDemo={toggleDemo}>
      {run && <Approval run={run} busy={busy} stale={stale} focused={ui.focus === "approval"} waiting={waiting} onPropose={action => incident.propose("manual", action)} onDecide={decide} />}
    </VoiceRail>
  </div>;
}
