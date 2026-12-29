import type { Run } from "../lib/api";
import { simTime } from "../lib/time";
import { Icon, statusIcon } from "./icons";

const SEVERITY = { healthy: "Healthy", degraded: "Degraded", critical: "Critical", recovering: "Recovering", recovered: "Resolved", mitigated: "Mitigated" };
export const latest = (run: Run) => run.history.at(-1)!;
export const payments = (run: Run) => latest(run).services.payments!;

export function IncidentHeader({ run, children }: { run: Run; children?: React.ReactNode }) {
  const deploy = run.events.find(e => e.kind === "deploy");
  return <div className="incident">
    <span className={`badge ${run.health}`} data-testid="status" data-state={`${run.phase} ${run.health}`}>
      <Icon name={statusIcon(run.health)} />{SEVERITY[run.health]}
    </span>
    <h1>Payment failures</h1>
    <p>payments v{run.version}{deploy && ` · started ${simTime(deploy.tick).slice(0, 5)}`}</p>
    {children}
  </div>;
}

export function Stale({ run, attempt }: { run: Run; attempt: number }) {
  return <div className="alert" role="alert" data-testid="stale">
    <Icon name="alert" /><span><b>Disconnected.</b> Showing data from {simTime(run.tick)}. Reconnecting, <span data-testid="attempt">attempt {attempt}</span>.
      Actions are disabled until the server state is restored.</span>
  </div>;
}

export function Summary({ run, onRestart, disabled }: { run: Run; onRestart: () => void; disabled: boolean }) {
  const { report } = run;
  if (!report) return null;
  const now = latest(run), mitigated = run.phase === "mitigated";
  const after = { error_pct: payments(run).error_pct, p95_ms: payments(run).p95_ms, pool_size: now.pool_size };
  const rows = [["Charge error rate", "error_pct", "%"], ["p95 · payments", "p95_ms", "ms"], ["DB pool size", "pool_size", ""]] as const;
  const count = (n: number) => n.toLocaleString("en-US");
  return <section className={`report ${mitigated ? "mitigated" : ""}`} aria-label="Incident summary">
    <div><h2><Icon name={mitigated ? "shield" : "check"} />{mitigated ? "Mitigated" : "Recovered"} at {simTime(report.recovered_tick).slice(0, 5)}</h2>
      <p>{mitigated
        ? `Charges no longer fail, but the rate limit is still rejecting ${now.rejected_pct}% of requests. ${count(report.failed_requests)} failed and ${count(report.rejected_requests!)} were rejected.`
        : run.incident === 2 ? `${count(report.failed_requests)} charges failed before the system recovered.`
        : `v2.3.2 cut the DB pool from 40 to 4 and ${count(report.failed_requests)} charges failed. Rolling back restored it.`}</p></div>
    <table>
      <thead><tr><th /><th>Before</th><th>Worst</th><th>Now</th></tr></thead>
      <tbody>{rows.map(([label, key, unit]) => <tr key={key}>
        <th>{label}</th><td>{Math.round(report.before[key])}{unit}</td>
        <td className="bad">{Math.round(report.worst[key])}{unit}</td><td className="good">{Math.round(after[key])}{unit}</td>
      </tr>)}</tbody>
    </table>
    <button className="btn primary" disabled={disabled} onClick={onRestart}><Icon name="recover" />Run again</button>
  </section>;
}

function Spark({ values }: { values: number[] }) {
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const points = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * 100},${20 - ((v - min) / (max - min || 1)) * 18}`);
  return <svg viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true">
    <polyline points={points.join(" ")} fill="none" stroke="var(--tone)" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function Metrics({ run }: { run: Run }) {
  const history = run.history.slice(-200), now = latest(run), p = payments(run);
  const tone = (bad: boolean) => bad ? (run.phase === "recovering" ? "recovering" : "critical") : "healthy";
  const cards = [
    { label: "Charge error rate", value: run.errors, unit: "%", tone: tone(run.errors > 0),
      series: history.map(s => s.services.payments!.error_pct), testid: "error-rate" },
    { label: "p95 latency · payments", value: Math.round(p.p95_ms), unit: "ms", tone: tone(p.p95_ms > 250),
      series: history.map(s => s.services.payments!.p95_ms) },
    { label: "DB pool in use", value: now.pool_in_use, unit: `/ ${now.pool_size}`, tone: tone(now.pool_in_use / now.pool_size > 0.8),
      series: history.map(s => s.pool_in_use / s.pool_size) },
    { label: "Pool queue", value: Math.round(now.pool_waiting), unit: "req", tone: tone(now.pool_waiting > 0),
      series: history.map(s => s.pool_waiting) },
    { label: "Gateway requests", value: Math.round(now.services["api-gateway"]!.rps),
      unit: now.rejected_pct! > 0 ? `rps · ${Math.round(now.rejected_pct!)}% rejected` : "rps",
      tone: now.rejected_pct! > 0 ? "degraded" : "healthy",
      series: history.map(s => s.services["api-gateway"]!.rps) },
  ];
  return <section className="strip" aria-label="Live metrics">
    {cards.map(card => <div key={card.label} className={`metric ${card.tone}`}>
      <h2>{card.label}</h2>
      <span className="value" data-testid={card.testid}>{card.value}<small>{card.unit}</small></span>
      <Spark values={card.series} />
    </div>)}
  </section>;
}
