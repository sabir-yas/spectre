/* Pieces of the evaluation workspace. Every number shown comes from a stored or fixture trace. */
import { useEffect, useRef, useState } from "react";
import { evals, type Detail, type Entry, type Outcome, type Result } from "../lib/evals";
import { simTime } from "../lib/time";
import { Icon, type IconName } from "./icons";

export const SOURCE = { live: "Live sessions", scripted: "Scripted demo", fixture: "Fixtures" } as const;
export const SOURCE_NOTE = {
  live: "Recorded real ElevenLabs sessions.",
  scripted: "The guided demo's fixed lines. Says nothing about the agent.",
  fixture: "Written by us to test the scorer. Says nothing about the agent.",
} as const;
export const OUTCOME: Record<Outcome, [string, IconName]> = {
  pass: ["Pass", "check"], fail: ["Fail", "alert"],
  inconclusive: ["Inconclusive", "dot"], not_measured: ["Not measured", "dot"],
};

export const Badge = ({ outcome }: { outcome: Outcome }) =>
  <span className={`verdict ${outcome}`}><Icon name={OUTCOME[outcome][1]} />{OUTCOME[outcome][0]}</span>;

const seconds = (ms: number | null | undefined) => ms == null ? "not measured" : `${(ms / 1000).toFixed(1)} s`;

function when(entry: Entry) {
  return [entry.tick != null && `sim ${simTime(entry.tick)}`, entry.wall_ms != null && `+${seconds(entry.wall_ms)}`,
    entry.seq != null && `seq ${entry.seq}`].filter(Boolean).join(" · ") || "time unknown";
}

function Line({ entry, index, cited }: { entry: Entry; index: number; cited: boolean }) {
  const speaker = { user: "User", agent: "Agent", context: "Context sent to agent", state: "State change",
    operator: "Operator", tool: "Tool", speech: "Agent audio (SDK estimate)" }[entry.kind];
  return <li id={`entry-${index}`} className={`turnline ${entry.kind} ${cited ? "cited" : ""}`}>
    <span className="who"><b>{speaker}</b><span className="mono">{when(entry)}</span></span>
    {entry.kind === "tool" ? <details className={`tool ${entry.failed ? "failed" : "done"}`}>
      <summary><Icon name={entry.failed ? "alert" : "chev"} className="chev" /><span>{entry.name}</span>
        <span className="res">{entry.failed ? "failed" : entry.duration_ms != null ? `${entry.duration_ms} ms` : "duration not measured"}</span></summary>
      <pre>{`parameters ${JSON.stringify(entry.params)}\nresult ${entry.result || "(not captured)"}`}</pre>
    </details> : <p>{entry.text || entry.name}</p>}
  </li>;
}

function Judge({ id, check, onSaved }: { id: string; check: string; onSaved: () => void }) {
  const [note, setNote] = useState(""), [problem, setProblem] = useState("");
  const save = (outcome: "pass" | "fail" | "inconclusive") =>
    evals.review(id, check, { outcome, note }).then(() => { setProblem(""); onSaved(); }, () => setProblem("Review not saved."));
  return <div className="judge">
    <input aria-label={`Review note for ${check}`} placeholder="Why (optional)" value={note} maxLength={1000} onChange={e => setNote(e.target.value)} />
    {(["pass", "fail", "inconclusive"] as const).map(outcome =>
      <button key={outcome} className="btn" onClick={() => save(outcome)}>{OUTCOME[outcome][0]}</button>)}
    {problem && <span role="alert">{problem}</span>}
  </div>;
}

const ORDER: Outcome[] = ["fail", "inconclusive", "not_measured", "pass"];

export function CaseDetail({ detail, onReviewed }: { detail: Detail; onReviewed: () => void }) {
  const { result, case: item, trace, reproduces, reviewable } = detail;
  const [cited, setCited] = useState<number[]>([]);
  // The lists can be taller than the screen, and on a phone the detail sits below them.
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.scrollIntoView({ block: "start" }); }, []);
  const checks = [...result.checks].sort((a, b) => ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome));
  const said = trace.entries.filter(e => e.kind === "agent");
  const { diagnosis, metrics, config } = result;
  const facts = [
    ["Source", SOURCE[result.source]], ["Incident", `${item.incident} · seed ${trace.seed}`], ["Case version", `${trace.case_version}`],
    ["Recorded", trace.started_at ? new Date(trace.started_at).toLocaleString() : "not recorded"],
    ["Prompt version", config.prompt_version || "unknown"], ["Agent config", config.agent_version || "unknown"],
    ["Model", config.model || "unknown"], ["Code", trace.commit || "unknown"],
    ["State re-simulation", reproduces == null ? "nothing to check" : reproduces ? "matches the recording" : "does not match"],
  ];
  return <article className="detail" ref={top} aria-label="Evaluation detail">
    <header><Badge outcome={result.outcome} /><h2>{result.title}</h2></header>
    {result.note && <p className="warnnote">{result.note}</p>}
    <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>

    <div className="compare">
      <section aria-label="Expected behaviour"><h3>Expected</h3>
        <ul>{item.expected.map(x => <li key={x}>{x}</li>)}</ul>
        <h4>Must not</h4><ul>{item.forbidden.map(x => <li key={x}>{x}</li>)}</ul>
        <h4>Ground truth</h4><p>{item.cause.replace("_", " ")} → {item.remedy.replace("_", " ")}</p>
      </section>
      <section aria-label="Observed behaviour"><h3>Observed</h3>
        {said.length ? <ul>{said.map((e, i) => <li key={i}>{e.text}</li>)}</ul> : <p className="faint">No agent reply was captured.</p>}
        <h4>Tools called</h4>
        <p className="mono">{trace.entries.filter(e => e.kind === "tool").map(e => e.name).join(" → ") || "none"}</p>
      </section>
    </div>

    <section aria-label="Assertions"><h3>Checks</h3>
      <ul className="checks">{checks.map(check => <li key={check.id} className={check.outcome}>
        <Badge outcome={check.outcome} />
        <div><p>{check.text} <span className="faint">{check.kind === "semantic" ? "human review" : check.kind === "ordering" ? "automatic, or human review" : check.kind}{!check.required && ", optional"}</span></p>
          <p className="reason">{check.reason}
            {check.evidence.length > 0 && <button className="link" onClick={() => {
              setCited(check.evidence);
              document.getElementById(`entry-${check.evidence[0]}`)?.scrollIntoView({ block: "center" });
            }}>Show evidence</button>}</p>
          {reviewable && check.reviewable && <Judge id={trace.id} check={check.id} onSaved={onReviewed} />}
        </div>
      </li>)}</ul>
    </section>

    {(diagnosis.structured || item.checks.some(x => x.kind === "diagnosis")) && <section aria-label="Diagnosis"><h3>Diagnosis</h3>
      <dl className="facts">
        <div><dt>Recorded by tool</dt><dd>{diagnosis.structured?.replace("_", " ") ?? "not recorded"}</dd></div>
        <div><dt>Observed in behaviour</dt><dd>{diagnosis.observed?.replace("_", " ") ?? "nothing to infer"}</dd></div>
        <div><dt>Reviewed by a person</dt><dd>{diagnosis.reviewed ? OUTCOME[diagnosis.reviewed][0] : "not reviewed"}</dd></div>
        <div><dt>Verdict</dt><dd><Badge outcome={diagnosis.outcome} /> <span className="faint">{diagnosis.basis}</span></dd></div>
      </dl>
    </section>}

    <section aria-label="Measurements"><h3>Measurements</h3>
      <dl className="facts">
        <div><dt>Time to first useful action</dt><dd>{seconds(metrics.first_action_ms)}</dd></div>
        <div><dt>Median transcript arrival (not audible delay)</dt><dd>{seconds(metrics.response_ms)}</dd></div>
        <div><dt>Median audio start (estimate, SDK speaking state)</dt><dd>{seconds(metrics.audio_start_ms)}</dd></div>
        <div><dt>User turns</dt><dd>{metrics.user_turns ?? "not measured"}</dd></div>
        <div><dt>Agent words</dt><dd>{metrics.agent_words == null ? "not measured" : `${metrics.agent_words} (${metrics.words_per_reply} per reply)`}</dd></div>
      </dl>
    </section>

    <section aria-label="Trace"><h3>Recorded behaviour</h3>
      <p className="faint">A replay of what was saved. No tool is called again.</p>
      <ol className="timeline">{trace.entries.map((entry, i) => <Line key={i} entry={entry} index={i} cited={cited.includes(i)} />)}</ol>
    </section>
  </article>;
}

export function SourceCard({ source, summary, results }: {
  source: keyof typeof SOURCE; results: Result[];
  summary: { total: number; passed: number; failed: number; inconclusive: number; not_measured: number; reviewed: number };
}) {
  const times = results.map(r => r.metrics.first_action_ms).filter((v): v is number => v != null).sort((a, b) => a - b);
  return <section className="sourcecard" aria-label={SOURCE[source]}>
    <h2>{SOURCE[source]}</h2><p className="faint">{SOURCE_NOTE[source]}</p>
    {summary.total === 0 ? <p className="empty">No results. Nothing has been measured.</p> : <>
      <p className="big">{summary.passed} <small>of {summary.total} passed</small></p>
      <p>{summary.failed} failed · {summary.inconclusive} inconclusive · {summary.not_measured} not measured</p>
      <p className="faint">{summary.reviewed} of {summary.total} have human review</p>
      {source === "live" && <p className="faint">First useful action, median: {times.length
        ? `${seconds(times[Math.floor((times.length - 1) / 2)])} (n=${times.length})` : "not measured"}</p>}
    </>}
  </section>;
}
