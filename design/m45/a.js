/* Direction A: a developer workspace. Sidebar, one reading column, the assistant docked beside it. */
const item = (i, label, go, current, dot) => `<button class="item" data-go="${go}" ${current ? 'aria-current="page"' : ""}>${icon(i, 21)}<span>${label}</span>${dot ? '<span class="dot"></span>' : ""}<span class="tip">${label}</span></button>`;
const live = () => ["incident", "pending", "recovery"].includes(state());

function side() {
  const s = state();
  return `<aside class="side"><a class="brand" href="#launch">${logo(24)}<span>spectre</span></a><nav aria-label="Main">
    <p class="group">Respond</p>${item("incidents", "Incidents", "launch", s === "launch")}
    ${live() ? item("overview", "INC-1 live", "incident", true, s !== "recovery") : ""}
    <p class="group">Quality</p>${item("evals", "Evaluations", "evals", s === "evals")}</nav>
    <div class="foot">${live() ? "" : `<p class="group">Synthetic sandbox</p>`}<button class="item" data-collapse>${icon("collapse", 21)}<span>Collapse</span><span class="tip">Expand</span></button></div></aside>`;
}

function topbar() {
  const s = state();
  const crumb = s === "evals" ? "<b>Evaluations</b>" : live() ? "Incidents / <b>INC-1 Payment timeouts</b>" : "<b>Incidents</b>";
  return `<header class="top"><span class="crumb">${crumb}</span>
    ${live() ? `<span class="status ${s === "recovery" ? "recovering" : "critical"}">${s === "recovery" ? "Recovering" : "Critical"}</span>` : ""}
    <span class="spacer"></span><span class="tag">Synthetic data</span>
    ${live() ? `<span class="status live">Live <span class="mono">${clock(run().tick)}</span></span><button class="iconbtn" aria-label="Pause simulation">${icon("pause", 18)}</button>` : ""}</header>`;
}

function card(n) {
  const r = D[`incident${n}`].critical;
  return `<article class="scenario"><header><span class="sev">SEV-1</span><time>${clock(r.events.at(-1).tick)}</time></header>
    <h2>INC-${n} Payment timeouts</h2>
    <p>${n === 1 ? "Customers cannot complete checkout. Payments is rejecting charges and latency has climbed." : "Charges started failing during the morning. Payments is slow and some requests never finish."}</p>
    <div class="preview">${chart([{ name: "error rate", cls: "s1", values: r.history.map(s => s.services.payments.error_pct) }], { w: 400, h: 64, max: 60, axis: false })}</div>
    <dl><div><dt>Errors</dt><dd>${r.errors}%</dd></div><div><dt>p95</dt><dd>${Math.round(last(r).services.payments.p95_ms)} ms</dd></div><div><dt>Since</dt><dd>${clock(r.events.at(-1).tick).slice(0, 5)}</dd></div></dl>
    <button class="primary" data-go="incident">Investigate INC-${n} ${icon("arrow", 17)}</button></article>`;
}

const launch = () => `<div class="page launch">
  <div class="lead"><h1>Incident response</h1><p class="muted">Investigate a synthetic outage by voice or by hand. Spectre can read the evidence and propose a fix; only your click applies it.</p></div>
  <h2 class="label">Open incidents</h2><div class="scenarios">${card(1)}${card(2)}</div>
  <div class="rows">
    <button class="row" data-go="incident">${icon("play", 20)}<span><b>Watch the guided demo</b><span>No microphone or account. About 40 seconds.</span></span>${icon("arrow", 18)}</button>
    <button class="row" data-go="evals">${icon("evals", 20)}<span><b>Agent evaluations</b><span>15 cases, with traces of what the agent did</span></span>${icon("arrow", 18)}</button></div>
  <ol class="how"><li><b>1 · Ask</b>Spectre reads logs, metrics and the last deploy.</li><li><b>2 · Review</b>It proposes one remediation and shows its evidence.</li><li><b>3 · Approve</b>You click. Saying “yes” does nothing.</li></ol></div>`;

function topology(r) {
  const s = last(r), label = { "api-gateway": "API gateway", checkout: "Checkout", payments: "Payments", database: "Database" };
  return `<ol class="topo">${SERVICES.map((n, i) => { const m = s.services[n];
    return `<li class="${m.status}"><b>${label[n]}</b><span class="mono">${Math.round(m.error_pct)}% err · ${Math.round(m.p95_ms)} ms</span><em>${m.status}</em></li>
    ${i < 3 ? `<li class="edge ${s.services[SERVICES[i + 1]].error_pct > 1 ? "failing" : ""}" aria-hidden="true"><span></span></li>` : ""}`; }).join("")}</ol>`;
}

const incident = () => { const r = run();
  return `<div class="page active">
  <dl class="metrics">${METRICS(r).map(([l, v, u, note, bad]) => `<div class="${bad ? "bad" : ""}"><dt>${l}</dt><dd>${v}<small>${u}</small></dd><p>${note}</p></div>`).join("")}</dl>
  <section class="block"><header><h2>Telemetry</h2>${legend}</header><div class="charts">
    <figure><figcaption>Error rate</figcaption>${chart(series(r, "error_pct"), { unit: "%", max: 60, ticks: r.history.map(s => s.tick), marks: marks(r) })}</figure>
    <figure><figcaption>p95 latency, ms</figcaption>${chart(series(r, "p95_ms"), { max: 800, ticks: r.history.map(s => s.tick), marks: marks(r) })}</figure></div></section>
  <section class="block"><header><h2>Request path</h2><span class="muted">requests flow right → failures travel back ←</span></header>${topology(r)}</section>
  <section class="block evidence"><header><div class="tabs" role="tablist">${[["logs", "Logs"], ["diff", "Deploy diff"], ["timeline", "Timeline"]].map(([k, l]) =>
    `<button role="tab" data-tab="${k}" aria-selected="${k === (state() === "pending" ? "diff" : "logs")}">${l}</button>`).join("")}</div>
    ${state() === "pending" ? `<span class="opened">${icon("tool", 14)}opened by Spectre</span>` : ""}</header>
    <ul class="logs" data-panel="logs" ${state() === "pending" ? "hidden" : ""}>${logRows(r)}</ul>
    <div data-panel="diff" class="${state() === "pending" ? "touched" : ""}" ${state() === "pending" ? "" : "hidden"}>${diff}</div>
    <ol class="events" data-panel="timeline" hidden>${timeline(r)}</ol></section></div>`; };

const evals = () => { const e = evalsBody();
  return `<div class="page evalpage"><div class="lead"><h1>Evaluations</h1><p class="muted">Each source is counted on its own. There is no combined score.</p></div>
  <div class="sources">${e.sources.map(([t, note, body]) => `<section><h2>${t}</h2><p class="muted">${note}</p><p class="figure">${body || "Nothing measured in this prototype"}</p></section>`).join("")}</div>
  <div class="split"><div class="scroll"><table><thead><tr><th>Outcome</th><th>Case</th><th class="num">Incident</th><th class="num">Checks</th></tr></thead><tbody>${e.rows}</tbody></table></div>
  <aside id="detail">${e.detail(e.first)}</aside></div></div>`; };

const assistant = () => {
  const vs = voiceState(), idle = vs === "idle";
  return `<aside class="assistant ${live() ? "live" : ""}" aria-label="Spectre assistant">
    <header><h2>Assistant</h2><span class="vstate ${vs}">${VOICE[vs][0]}</span></header>
    ${bars(46)}
    <div class="talk">${transcript() || `<div class="empty"><p>Start a session and ask:</p><ul><li>“What broke?”</li><li>“Did the last deploy change anything?”</li><li>“What would fix it?”</li></ul></div>`}</div>
    <div class="dock">${approval()}${session()}<small>${idle ? "Voice uses your microphone and ElevenLabs credits." : "It can propose. It cannot approve."}</small></div></aside>`;
};

boot(() => {
  const s = state();
  $("#app").innerHTML = `<div class="shell">${side()}${topbar()}<div class="work">
    <main>${s === "launch" ? launch() : s === "evals" ? evals() : incident()}</main>${s === "evals" ? "" : assistant()}</div></div>${switcher("b")}`;
  const talk = $(".talk"); if (talk) talk.scrollTop = talk.scrollHeight;
});
