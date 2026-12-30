/* Before (or between) investigations. Symptoms only: cause and remedy are for the responder to find. */
import previews from "../lib/previews.json";
import type { Incident } from "../lib/api";
import { Icon } from "./icons";

const SYMPTOMS: Record<number, string> = {
  1: "Customers cannot complete checkout. Payments is rejecting charges and latency has climbed.",
  2: "Charges started failing during the morning. Payments is slow and some requests never finish.",
};
const MAX = 60; // percent, the same scale on both cards so they compare honestly

function Preview({ values, label }: { values: number[]; label: string }) {
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${38 - (Math.min(v, MAX) / MAX) * 36}`);
  return <svg className="preview" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={label}>
    <polyline points={points.join(" ")} fill="none" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function Launch({ busy, blocked, demo, invited, onInvestigate, onDemo }: {
  busy: boolean; blocked: boolean; demo: string; invited: boolean; onInvestigate: (incident: Incident) => void; onDemo: () => void;
}) {
  return <div className="launch">
    <h1>Incident response</h1>
    <p className="lead">Investigate a synthetic outage by voice or by hand. Spectre can read the evidence and propose a fix; only your click applies it.</p>
    {invited && <p className="invited" role="status"><Icon name="mic" />Reviewer access: live voice is ready. Press Start voice session and ask what broke.</p>}
    <button className={`guided ${invited ? "" : "primary"}`} onClick={onDemo}><Icon name={demo === "Stop demo" ? "stop" : "play"} />
      <span><b>{demo}</b><small>40 seconds, scripted. No microphone or account.</small></span><Icon name="arrow" /></button>
    <h2>Open incidents</h2>
    <div className="scenarios">{previews.map(p => <article key={p.incident} className="scenario">
      <p className="sev">SEV-1</p>
      <h3>INC-{p.incident} Payment failures</h3>
      <p>{SYMPTOMS[p.incident]}</p>
      <figure><figcaption>Charge error rate, last 8 min</figcaption>
        <Preview values={p.series} label={`Charge error rate rising to ${p.errors}%`} /></figure>
      <dl><div><dt>Errors</dt><dd>{p.errors}%</dd></div><div><dt>p95 latency</dt><dd>{p.p95_ms} ms</dd></div></dl>
      <button className="btn primary" disabled={blocked} onClick={() => onInvestigate(p.incident as Incident)}>
        Investigate INC-{p.incident}<Icon name="arrow" /></button>
    </article>)}</div>
    {blocked && !busy && <p className="lead">End the voice session to start another incident.</p>}
    <div className="rows">
      <a className="routerow" href="/evals"><Icon name="evals" />
        <span><b>Agent evaluations</b><small>How the assistant is tested, with traces of what it did.</small></span><Icon name="arrow" /></a>
    </div>
  </div>;
}
