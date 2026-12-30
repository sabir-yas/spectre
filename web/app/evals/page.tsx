"use client";
import { useCallback, useEffect, useState } from "react";
import { Badge, CaseDetail, OUTCOME, SOURCE, SourceCard } from "../../components/evals";
import { Icon } from "../../components/icons";
import { Sidebar } from "../../components/Shell";
import { evals, type Case, type Detail, type Outcome, type Overview } from "../../lib/evals";

type Filters = { incident: string; source: string; outcome: string };
const ALL: Filters = { incident: "", source: "", outcome: "" };

export default function Evaluations() {
  const [data, setData] = useState<{ overview: Overview; cases: Case[] }>();
  const [detail, setDetail] = useState<Detail>();
  const [filters, setFilters] = useState<Filters>(ALL);
  const [problem, setProblem] = useState("");

  const load = useCallback(() => Promise.all([evals.overview(), evals.cases()]).then(
    ([overview, cases]) => { setData({ overview, cases }); setProblem(""); },
    () => setProblem("Evaluations are unavailable. Start the API with SPECTRE_EVAL=1.")), []);

  const open = useCallback((id: string) => evals.detail(id).then(next => {
    setDetail(next);
    history.replaceState(null, "", `?result=${id}`);
  }, () => setProblem("That result could not be loaded.")), []);

  useEffect(() => {
    load();
    const id = new URLSearchParams(location.search).get("result");
    if (id) open(id);
  }, [load, open]);

  const results = data?.overview.results ?? [];
  const shown = results.filter(r => (!filters.incident || String(r.incident) === filters.incident)
    && (!filters.source || r.source === filters.source) && (!filters.outcome || r.outcome === filters.outcome));
  const failures = shown.flatMap(r => r.checks.filter(c => c.outcome === "fail").map(c => ({ result: r, check: c })));
  const cases = (data?.cases ?? []).filter(c => !filters.incident || String(c.incident) === filters.incident);
  const select = (key: keyof Filters, label: string, options: [string, string][]) =>
    <label>{label}<select value={filters[key]} onChange={e => setFilters(f => ({ ...f, [key]: e.target.value }))}>
      <option value="">All</option>{options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select></label>;

  return <div className="evals">
    <Sidebar current="evals" />
    <header className="top"><span className="title">Evaluations</span><span className="spacer" /><span className="synthetic">Synthetic data</span></header>
    <main aria-busy={!data && !problem}>
      <h1>Agent evaluations</h1>
      <p className="muted">Sources are counted separately and never combined into one score. Software tests are a separate thing again: run them with npm test.</p>
      {data && !data.overview.recording && <p className="muted">These are curated synthetic examples that test the scorer. No visitor&apos;s session is recorded here.</p>}
      {problem && <p className="alert" role="alert"><Icon name="alert" />{problem}</p>}
      {data && <>
        <div className="sources">{data.overview.summary.map(s =>
          <SourceCard key={s.source} source={s.source} summary={s} />)}</div>

        <div className="evalfilters" role="group" aria-label="Filters">
          {select("incident", "Incident", [["1", "Incident 1"], ["2", "Incident 2"]])}
          {select("source", "Source", Object.entries(SOURCE))}
          {select("outcome", "Outcome", (Object.keys(OUTCOME) as Outcome[]).map(o => [o, OUTCOME[o][0]]))}
        </div>

        <div className="evalcols">
          <div className="lists">
            <section aria-label="Failure analysis"><h2>Failures <small>{failures.length}</small></h2>
              {failures.length === 0 && <p className="empty">No failed checks in this selection. That is not the same as passing.</p>}
              <ul>{failures.map(({ result, check }) => <li key={`${result.trace_id} ${check.id}`}>
                <button onClick={() => open(result.trace_id)}><b>{check.text}</b>
                  <span className="faint">{result.title} · {SOURCE[result.source]} · {check.reason}</span></button>
              </li>)}</ul>
            </section>
            <section aria-label="Results"><h2>Results <small>{shown.length} of {results.length}</small></h2>
              {shown.length === 0 && <p className="empty">No results match.</p>}
              <ul>{shown.map(r => <li key={r.trace_id}>
                <button aria-current={detail?.trace.id === r.trace_id} onClick={() => open(r.trace_id)}>
                  <Badge outcome={r.outcome} /><b>{r.title}</b>
                  <span className="faint">{SOURCE[r.source]} · incident {r.incident}</span></button>
              </li>)}</ul>
            </section>
            <section aria-label="Cases"><h2>Cases <small>{cases.length}</small></h2>
              <ul>{cases.map(c => {
                const live = results.filter(r => r.source === "live" && r.case_id === c.id).length;
                return <li key={c.id} className="caserow"><span><b>{c.title}</b>
                  <span className="faint">incident {c.incident} · {live ? `${live} live` : "no live result"}</span></span>
                  {data.overview.recording && <a className="btn" href={`/?case=${c.id}`} aria-label={`Record: ${c.title}`}>Record</a>}</li>;
              })}</ul>
            </section>
          </div>
          {detail ? <CaseDetail key={detail.trace.id} detail={detail} onReviewed={() => { open(detail.trace.id); load(); }} />
            : <p className="detail empty">Choose a result to see what was expected, what happened and the full trace.</p>}
        </div>
      </>}
    </main>
  </div>;
}
