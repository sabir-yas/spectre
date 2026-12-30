import { useEffect, useState } from "react";
import type { Run } from "../lib/api";
import type { Connection } from "../lib/stream";
import { simTime } from "../lib/time";
import { Icon, Logo } from "./icons";
import { IncidentStatus } from "./Incident";

// Set at build time. A link that would lead nowhere is not shown.
const LINKS = [["Source code", process.env.NEXT_PUBLIC_REPO_URL], ["Demo video", process.env.NEXT_PUBLIC_VIDEO_URL]]
  .filter((link): link is [string, string] => Boolean(link[1]));

/** Narrow windows start collapsed; a choice made by hand is remembered. */
function useCollapsed() {
  const [collapsed, set] = useState(false);
  useEffect(() => {
    const saved = localStorage.getItem("spectre-nav");
    set(saved ? saved === "closed" : matchMedia("(max-width:1300px)").matches);
  }, []);
  return [collapsed, () => set(value => {
    localStorage.setItem("spectre-nav", value ? "open" : "closed");
    return !value;
  })] as const;
}

export function Sidebar({ current, run, onHome, onRun }: {
  current: "incidents" | "run" | "evals"; run?: Run; onHome?: () => void; onRun?: () => void;
}) {
  const [collapsed, toggle] = useCollapsed();
  const item = (id: typeof current) => ({ className: "item", "aria-current": current === id ? "page" as const : undefined });
  const incidents = <><Icon name="incidents" /><span className="label">Incidents</span></>;
  return <div className={`side ${collapsed ? "collapsed" : ""}`}>
    <a className="brand" href="/"><Logo /><span className="label">spectre</span></a>
    <nav aria-label="Main">
      <p className="group">Respond</p>
      {onHome ? <button {...item("incidents")} data-tip="Incidents" onClick={onHome}>{incidents}</button>
        : <a {...item("incidents")} data-tip="Incidents" href="/">{incidents}</a>}
      {run && <button {...item("run")} data-tip={`INC-${run.incident}`} onClick={onRun}>
        <Icon name="overview" /><span className="label">INC-{run.incident}</span>
        {run.phase !== "recovered" && <i className={`dot ${run.health}`} />}</button>}
      <p className="group">Quality</p>
      <a {...item("evals")} data-tip="Evaluations" href="/evals"><Icon name="evals" /><span className="label">Evaluations</span></a>
    </nav>
    {LINKS.length > 0 && <p className="links">{LINKS.map(([text, href]) =>
      <a key={text} href={href} target="_blank" rel="noreferrer">{text}</a>)}</p>}
    <button className="item collapse" aria-expanded={!collapsed} data-tip="Expand" onClick={toggle}>
      <Icon name="collapse" /><span className="label">{collapsed ? "Expand" : "Collapse"}</span></button>
  </div>;
}

/** Incident controls appear only while an incident is on screen. */
export function Topbar({ title, run, connection, busy, blocked, onPause, onRestart }: {
  title: string; run?: Run; connection: Connection; busy: boolean; blocked: boolean; onPause: () => void; onRestart: () => void;
}) {
  const live = connection === "live";
  return <header className="top">
    {run ? <><span className="crumb">Incidents /</span><h1>INC-{run.incident} {title}</h1><IncidentStatus run={run} /></>
      : <span className="title">{title}</span>}
    <span className="spacer" />
    <span className="synthetic">Synthetic data</span>
    {run && <>
      <span className={`conn ${live ? "" : "degraded"}`} data-testid="connection">
        <i className="dot" /><span>{live ? "Live" : connection === "connecting" ? "Connecting" : "Reconnecting"}<span className="seq"> · seq {run.seq.toLocaleString("en-US")}</span></span>
      </span>
      <div className="clock" data-testid="clock">
        <span>{simTime(run.tick)}</span><span className="speed">{run.paused ? "paused" : `${run.speed}×`}</span>
        <button disabled={busy} onClick={onPause} aria-label={`${run.paused ? "Resume" : "Pause"} simulation`}>
          <Icon name={run.paused ? "play" : "pause"} /></button>
        <button disabled={blocked} onClick={onRestart} aria-label="Restart simulation"><Icon name="recover" /></button>
      </div>
    </>}
  </header>;
}
