/* Three measures on three axes sharing one time scale and one cursor. */
import { useEffect, useRef, useState } from "react";
import type { Run } from "../lib/api";
import { simTime } from "../lib/time";

type Sample = Run["history"][number];
type Line = { name: string; color: string; get: (s: Sample) => number; dashed?: boolean };

const SPAN = 240; // ticks: 8 simulated minutes
const LEFT = 36, RIGHT = 74, AXIS = 18, GAP = 6;
const payments = (s: Sample) => s.services.payments!;
const gateway = (s: Sample) => s.services["api-gateway"]!;
const PANELS: { title: string; max: number; ticks: number[]; guide?: [number, string]; lines: Line[] }[] = [
  { title: "Error rate (%)", max: 50, ticks: [0, 25, 50], lines: [
    { name: "gateway", color: "var(--series-gateway)", get: s => gateway(s).error_pct },
    { name: "payments", color: "var(--series-payments)", get: s => payments(s).error_pct }] },
  { title: "p95 latency (ms)", max: 800, ticks: [0, 400, 800], guide: [500, "acquire timeout"], lines: [
    { name: "gateway", color: "var(--series-gateway)", get: s => gateway(s).p95_ms },
    { name: "payments", color: "var(--series-payments)", get: s => payments(s).p95_ms }] },
  { title: "DB connections", max: 44, ticks: [0, 20, 40], lines: [
    { name: "pool size", color: "var(--text-3)", get: s => s.pool_size, dashed: true },
    { name: "in use", color: "var(--series-payments)", get: s => s.pool_in_use }] },
];

export type Marker = { tick: number; label?: string; color: string };

export function Charts({ history, tick, markers, cursor, onCursor }: {
  history: Sample[]; tick: number; markers: Marker[];
  cursor: number | undefined; onCursor: (tick: number | undefined) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [{ width, height }, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setSize(entry.contentRect));
    observer.observe(host.current!);
    return () => observer.disconnect();
  }, []);

  const begin = tick - SPAN;
  const data = history.filter(s => s.tick >= begin);
  const x = (t: number) => LEFT + ((t - begin) / SPAN) * (width - LEFT - RIGHT);
  const panel = (height - AXIS) / PANELS.length;
  const at = data.length && cursor !== undefined
    ? data.reduce((best, s) => Math.abs(s.tick - cursor) < Math.abs(best.tick - cursor) ? s : best) : undefined;

  const move = (t: number) => onCursor(Math.round(Math.max(data[0].tick, Math.min(tick, t))));

  return <div className="charts" ref={host} data-testid="charts">
    {width > 0 && data.length > 0 && <svg viewBox={`0 0 ${width} ${height}`} tabIndex={0} role="img"
      aria-label={`Error rate, p95 latency and database connections from ${simTime(begin)} to ${simTime(tick)}. Arrow keys move the cursor.`}
      onPointerMove={e => move(begin + ((e.clientX - e.currentTarget.getBoundingClientRect().left - LEFT) / (width - LEFT - RIGHT)) * SPAN)}
      onPointerLeave={() => onCursor(undefined)} onBlur={() => onCursor(undefined)}
      onFocus={() => cursor === undefined && move(tick)}
      onKeyDown={e => {
        const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key];
        if (step) { e.preventDefault(); move((cursor ?? tick) + step); }
        if (e.key === "Escape") onCursor(undefined);
      }}>
      {PANELS.map((p, i) => {
        const top = i * panel + 24, bottom = (i + 1) * panel - GAP;
        const y = (v: number) => bottom - (v / p.max) * (bottom - top);
        // End labels, nudged apart when two series finish close together.
        const ends = p.lines.map(line => ({ ...line, y: y(line.get(data.at(-1)!)) })).sort((a, b) => a.y - b.y);
        ends.forEach((end, k) => { if (k && end.y - ends[k - 1].y < 12) end.y = ends[k - 1].y + 12; });
        return <g key={p.title}>
          <text className="title" x={12} y={i * panel + 11}>{p.title}</text>
          {p.ticks.map(v => <g key={v}>
            <line x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} stroke="var(--border)" />
            <text x={LEFT - 6} y={y(v) + 4} textAnchor="end">{v}</text>
          </g>)}
          {p.guide && <>
            <line x1={LEFT} x2={width - RIGHT} y1={y(p.guide[0])} y2={y(p.guide[0])} stroke="var(--border-strong)" strokeDasharray="2 3" />
            <text x={width - RIGHT - 4} y={y(p.guide[0]) + 12} textAnchor="end">{p.guide[1]} {p.guide[0]}</text>
          </>}
          {p.lines.map(line => <path key={line.name} fill="none" stroke={line.color}
            strokeWidth={line.dashed ? 1.5 : 2} strokeDasharray={line.dashed ? "4 3" : undefined}
            d={data.map((s, k) => k ? `H${x(s.tick)}V${y(line.get(s))}` : `M${x(s.tick)},${y(line.get(s))}`).join("")} />)}
          {ends.map(end => <g key={end.name}>
            <rect x={width - RIGHT + 5} y={end.y - 1} width={7} height={2} fill={end.color} />
            <text x={width - RIGHT + 15} y={end.y + 4}>{end.name}</text>
          </g>)}
        </g>;
      })}
      {markers.filter(m => m.tick >= begin).map(m => <g key={`${m.tick}${m.color}`}>
        <line x1={x(m.tick)} x2={x(m.tick)} y1={14} y2={height - AXIS} stroke={m.color} strokeOpacity={0.55} strokeDasharray="3 3" />
        {m.label && <text x={Math.min(Math.max(x(m.tick) + 4, 124), width - RIGHT - 60)} y={11} style={{ fill: m.color }}>{m.label}</text>}
      </g>)}
      {Array.from({ length: 5 }, (_, i) => (Math.ceil(begin / 60) + i) * 60).filter(t => t <= tick).map(t =>
        <text key={t} x={x(t)} y={height - 4} textAnchor="middle">{simTime(t).slice(0, 5)}</text>)}
      {at && <line x1={x(at.tick)} x2={x(at.tick)} y1={14} y2={height - AXIS} stroke="var(--text-2)" />}
    </svg>}
    {at && <div className="tip" data-testid="tip"
      style={x(at.tick) > width / 2 ? { right: width - x(at.tick) + 10 } : { left: x(at.tick) + 10 }}>
      {simTime(at.tick)}<br />
      <i style={{ ["--c" as string]: "var(--series-payments)" }} />payments {payments(at).error_pct}% · {Math.round(payments(at).p95_ms)}ms<br />
      <i style={{ ["--c" as string]: "var(--series-gateway)" }} />gateway {gateway(at).error_pct}% · {Math.round(gateway(at).p95_ms)}ms<br />
      pool {at.pool_in_use}/{at.pool_size} · {Math.round(at.pool_waiting)} waiting
    </div>}
  </div>;
}

/** The deploy, plus every later step where a replica lost its pool. */
export function deployMarkers(run: Run): Marker[] {
  const deploy = run.events.find(e => e.kind === "deploy");
  const steps = run.history.slice(1).filter((s, i) => s.pool_size < run.history[i].pool_size && s.tick !== deploy?.tick);
  return [...(deploy ? [{ tick: deploy.tick, color: "var(--warning)", label: "▲ deploy v2.3.2" }] : []),
    ...steps.map(s => ({ tick: s.tick, color: "var(--warning)" }))];
}

export const approvalMarkers = (run: Run): Marker[] => run.events.filter(e => e.kind === "approve")
  .map(e => ({ tick: e.tick, color: "var(--healthy)", label: e.text.startsWith("Rate") ? "▼ rate limit" : "▼ rollback" }));
