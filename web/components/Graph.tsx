/* The request path. Requests flow one way, failures travel back. Each service shows its own p95. */
import type { Run } from "../lib/api";
import type { Service, Ui } from "../lib/ui";
import { Icon, statusIcon } from "./icons";
import { latest } from "./Incident";

const REPLICAS = 4, OLD_POOL = 10, NEW_POOL = 1; // mirrors api/sim/engine.py

export const starvedReplicas = (run: Run) =>
  Math.round((REPLICAS * OLD_POOL - latest(run).pool_size) / (OLD_POOL - NEW_POOL));

export function Graph({ run, ui }: { run: Run; ui: Ui }) {
  const sample = latest(run), bad = starvedReplicas(run);

  const spark = (name: Service) => {
    const values = run.history.slice(-240).map(h => h.services[name]!.p95_ms);
    const points = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * 100},${30 - (Math.min(v, 800) / 800) * 28}`);
    return <svg className="nodespark" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={points.join(" ")} fill="none" vectorEffect="non-scaling-stroke" /></svg>;
  };

  const node = (name: Service) => {
    const m = sample.services[name]!;
    const state = run.phase === "recovering" && m.status !== "healthy" ? "recovering" : m.status;
    const selected = ui.filter.service === name;
    return <button className={`node ${state} ${ui.focus === name ? "agent-focus" : ""}`} data-testid={`node-${name}`}
      aria-pressed={selected} onClick={() => ui.setFilter(f => ({ ...f, service: selected ? "" : name }))}>
      <b>{name}</b>
      <span className="state"><Icon name={statusIcon(state)} />{state}</span>
      {spark(name)}
      <span className="stats">
        <span><em>err</em> {m.error_pct}%</span><span><em>p95</em> {Math.round(m.p95_ms)}ms</span><span><em>rps</em> {Math.round(m.rps)}</span>
        {name === "database" && <span><em>load</em> {Math.round(sample.db_load_pct!)}%</span>}
        {name === "api-gateway" && sample.rejected_pct! > 0 && <span><em>429</em> {sample.rejected_pct}%</span>}
        {name === "payments" && <span className="replicas" role="img" aria-label={`${REPLICAS - bad} of ${REPLICAS} replicas healthy`}>
          {Array.from({ length: REPLICAS }, (_, i) => <i key={i} className={i < bad ? "bad" : ""} />)}<em>{REPLICAS - bad}/{REPLICAS} ok</em>
        </span>}
        {name === "payments" && <span>pool {sample.pool_in_use}/{sample.pool_size}
          {sample.pool_waiting >= .5 && ` · ${Math.round(sample.pool_waiting)} waiting`}</span>}
      </span>
    </button>;
  };

  const call = (to: Service) => {
    const { error_pct } = sample.services[to]!;
    return <div className={`edge ${error_pct >= 25 ? "critical" : error_pct > 0 ? "degraded" : ""}`}>
      <span className="fail">{error_pct > 0 ? "← 503" : "→"}</span>
    </div>;
  };

  const pool = sample.pool_waiting > 20 ? "critical" : sample.pool_waiting > 0 ? "degraded" : "";
  return <div className="graph">
    {node("api-gateway")}{call("checkout")}
    {node("checkout")}{call("payments")}
    {node("payments")}
    <div className={`edge ${pool}`}><span>→</span></div>
    {node("database")}
  </div>;
}
