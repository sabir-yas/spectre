import { useEffect, useRef } from "react";
import type { Run } from "../lib/api";
import { simTime } from "../lib/time";
import { SERVICES, type Service, type Tab, type Ui } from "../lib/ui";
import { Icon, type IconName } from "./icons";

const TABS: [Tab, string, IconName][] = [["logs", "Logs", "logs"], ["diff", "Deploy diff", "diff"]];
const SHOWN = 100;
const KIND_ICON: Record<Run["events"][number]["kind"], IconName> =
  { deploy: "diff", alert: "alert", request: "shield", approve: "check", cancel: "dot", recovered: "check",
    mitigated: "shield", failed: "alert" };

export function matching(run: Run, filter: Ui["filter"]) {
  const query = filter.query.toLowerCase();
  return run.logs.filter(line => (!filter.service || line.service === filter.service)
    && (!filter.errorsOnly || line.level === "error")
    && `${line.service} ${line.message}`.toLowerCase().includes(query));
}

function highlight(text: string, query: string) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((part, i) => i % 2 ? <mark key={i}>{part}</mark> : part);
}

function Logs({ run, ui }: { run: Run; ui: Ui }) {
  const lines = matching(run, ui.filter).slice(-SHOWN).reverse();
  if (!lines.length) return <p className="note">No log lines match this filter.</p>;
  return lines.map(line => <div key={`${line.tick} ${line.service} ${line.message}`}
    className={`row ${ui.cursor === line.tick ? "at" : ""}`}
    onPointerEnter={() => ui.setCursor(line.tick)} onPointerLeave={() => ui.setCursor(undefined)}>
    <span className="faint">{simTime(line.tick)}</span><span className="muted">{highlight(line.service, ui.filter.query)}</span>
    <span className={line.level}>{line.level}</span><span>{highlight(line.message, ui.filter.query)}</span>
  </div>);
}

function Diff({ run }: { run: Run }) {
  const [setting, before, , after] = run.diff.split(/\s+/);
  const deploy = run.events.find(e => e.kind === "deploy");
  return <>
    <div className="difffile"><Icon name="diff" /><span>payments · v2.3.1 → v2.3.2</span>
      {deploy && <span className="faint">{simTime(deploy.tick)}</span>}</div>
    <div className="line del"><span>1</span><span /><span>−</span><code>{setting}={before}</code></div>
    <div className="line add"><span /><span>1</span><span>+</span><code>{setting}={after}</code></div>
    {setting === "DB_POOL_SIZE" && <p className="note">Split across 4 replicas, each drops from 10 connections to 1.</p>}
  </>;
}

/** Left to right. Choosing an entry moves the chart cursor to that moment. */
export function Timeline({ run, ui }: { run: Run; ui: Ui }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { list.current!.scrollLeft = list.current!.scrollWidth; }, [run.events.length]);
  return <section className="track" aria-label="Timeline">
    <h2>Timeline</h2>
    <ol ref={list} data-testid="timeline">{run.events.map((entry, i) => <li key={i} className={`k-${entry.kind}`}>
      <button className={`event ${ui.cursor === entry.tick ? "at" : ""}`} onClick={() => ui.setCursor(entry.tick)}>
        <span className="when"><time>{simTime(entry.tick).slice(0, 5)}</time><span className="origin">{entry.origin}</span></span>
        <span className="what"><Icon name={KIND_ICON[entry.kind]} />{entry.text}</span>
      </button>
    </li>)}</ol>
  </section>;
}

export function Evidence({ run, ui }: { run: Run; ui: Ui }) {
  const focused = ui.focus === "logs" && ui.tab === "logs" || ui.focus === "diff" && ui.tab === "diff";
  return <section className={`panel evidence ${focused ? "agent-focus" : ""}`} aria-label="Evidence">
    <header>
      <div className="tabs" role="tablist">
        {TABS.map(([id, label, icon]) => <button key={id} role="tab" aria-selected={ui.tab === id} onClick={() => ui.show(id)}>
          <Icon name={icon} />{label}</button>)}
      </div>
      {ui.tab === "logs" && <div className="filters">
        <select aria-label="Service" value={ui.filter.service}
          onChange={e => ui.setFilter(f => ({ ...f, service: e.target.value as Service | "" }))}>
          <option value="">All services</option>
          {SERVICES.map(name => <option key={name}>{name}</option>)}
        </select>
        <input type="search" aria-label="Search logs" placeholder="Search logs" value={ui.filter.query}
          onChange={e => ui.setFilter(f => ({ ...f, query: e.target.value }))} />
        <button aria-pressed={ui.filter.errorsOnly} onClick={() => ui.setFilter(f => ({ ...f, errorsOnly: !f.errorsOnly }))}>Errors only</button>
      </div>}
    </header>
    <div className="tabbody" role="tabpanel" tabIndex={0} aria-label={ui.tab} data-testid="evidence">
      {ui.tab === "logs" ? <Logs run={run} ui={ui} /> : <Diff run={run} />}
    </div>
  </section>;
}
