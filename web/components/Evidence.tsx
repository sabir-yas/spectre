import type { Run } from "../lib/api";
import { simTime } from "../lib/time";
import type { Tab, Ui } from "../lib/ui";
import { Icon, type IconName } from "./icons";

const TABS: [Tab, string, IconName][] = [["logs", "Logs", "logs"], ["diff", "Deploy diff", "diff"], ["timeline", "Timeline", "clock"]];

export function Evidence({ run, ui }: { run: Run; ui: Ui }) {
  return <section className="panel evidence" aria-label="Evidence">
    <header><div className="tabs" role="tablist">
      {TABS.map(([id, label, icon]) => <button key={id} role="tab" aria-selected={ui.tab === id} onClick={() => ui.show(id)}>
        <Icon name={icon} />{label}</button>)}
    </div></header>
    <div className="tabbody" role="tabpanel" tabIndex={0} aria-label={ui.tab} data-testid="evidence">
      {ui.tab === "diff" && <pre>{run.diff}</pre>}
      {ui.tab === "timeline" && run.events.map((event, i) => <div className="row" key={i}>{event}</div>)}
      {ui.tab === "logs" && run.logs.filter(l => !ui.filter.service || l.service === ui.filter.service).slice(-60).reverse().map((line, i) => <div className="row" key={i}>
        <span className="faint">{simTime(line.tick)}</span><span className="muted">{line.service}</span>
        <span className={line.level}>{line.level}</span><span>{line.message}</span>
      </div>)}
    </div>
  </section>;
}
