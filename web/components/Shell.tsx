import type { Run } from "../lib/api";
import type { Connection } from "../lib/stream";
import { simTime } from "../lib/time";
import type { Tab } from "../lib/ui";
import { Icon, Logo, type IconName } from "./icons";

export function Topbar({ run, connection, busy, onPause }: {
  run?: Run; connection: Connection; busy: boolean; onPause: () => void;
}) {
  const live = connection === "live";
  return <header className="top">
    <span className="brand"><Logo />spectre</span>
    <span className="crumb">/ <b>sandbox</b></span>
    <span className="synthetic">SYNTHETIC</span>
    <span className="spacer" />
    {run && <>
      <span className={`conn ${live ? "" : "degraded"}`} data-testid="connection">
        <i className="dot" /><span>{live ? "Live" : connection === "connecting" ? "Connecting" : "Reconnecting"} · seq {run.seq.toLocaleString("en-US")}</span>
      </span>
      <div className="clock" data-testid="clock">
        <span>{simTime(run.tick)}</span><span>{run.paused ? "paused" : `${run.speed}×`}</span>
        <button disabled={busy} onClick={onPause} aria-label={`${run.paused ? "Resume" : "Pause"} simulation`}>
          <Icon name={run.paused ? "play" : "pause"} /><span className="word">{run.paused ? "Resume" : "Pause"}</span>
        </button>
      </div>
    </>}
  </header>;
}

const NAV: [Tab | "overview", string, IconName][] =
  [["overview", "Overview", "overview"], ["logs", "Logs", "logs"], ["diff", "Deploy diff", "diff"], ["timeline", "Timeline", "clock"]];

export function Nav({ current, onSelect }: { current: string; onSelect: (target: Tab | "overview") => void }) {
  return <nav className="rail-nav" aria-label="Sections">
    {NAV.map(([id, label, icon]) => <button key={id} aria-label={label} title={label}
      aria-current={current === id} onClick={() => onSelect(id)}><Icon name={icon} /></button>)}
    <a href="/evals" aria-label="Evaluations" title="Evaluations"><Icon name="shield" /></a>
  </nav>;
}
