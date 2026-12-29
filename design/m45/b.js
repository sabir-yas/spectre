/* Direction B: mission control. The system map is the centre, signals stack on one time axis,
 * and voice is a command deck across the bottom where approval appears in the flow of talking. */
const item = (i, label, go, current, dot) => `<button class="item" data-go="${go}" ${current ? 'aria-current="page"' : ""}>${icon(i, 21)}<span>${label}</span>${dot ? '<span class="dot"></span>' : ""}<span class="tip">${label}</span></button>`;
const live = () => ["incident", "pending", "recovery"].includes(state());

function side() {
  const s = state();
  return `<aside class="side"><a class="brand" href="#launch">${logo(24)}<span>spectre</span></a><nav aria-label="Main">
    ${item("incidents", "Board", "launch", s === "launch")}${live() ? item("overview", "INC-1", "incident", true, s !== "recovery") : ""}
    ${item("evals", "Evaluations", "evals", s === "evals")}</nav>
    <div class="foot"><button class="item" data-collapse>${icon("collapse", 21)}<span>Collapse</span><span class="tip">Expand</span></button></div></aside>`;
}

const topbar = () => { const s = state();
  return `<header class="top">${live() ? `<span class="state ${s === "recovery" ? "recovering" : "critical"}">${s === "recovery" ? "RECOVERING" : "CRITICAL"}</span><span class="crumb"><b>INC-1</b> payment timeouts</span>`
    : `<span class="crumb"><b>${s === "evals" ? "Evaluation record" : "Dispatch board"}</b></span>`}
    <span class="spacer"></span><span class="tag mono">synthetic</span>${live() ? `<span class="mono clock">${clock(run().tick)}</span><button class="iconbtn" aria-label="Pause simulation">${icon("pause", 18)}</button>` : ""}</header>`; };

const lane = n => { const r = D[`incident${n}`].critical;
  return `<article class="lane"><div class="who"><span class="sev">SEV-1</span><h2>INC-${n}</h2><p>${n === 1 ? "Checkout failing at the payment step" : "Morning failures on charges"}</p></div>
    <div class="trace"><span>charge error rate, last 8 min</span>${chart([{ name: "error rate", cls: "s1", values: r.history.map(s => s.services.payments.error_pct) }], { w: 620, h: 90, max: 60, unit: "%", ticks: r.history.map(s => s.tick) })}</div>
    <dl><div><dt>errors</dt><dd>${r.errors}%</dd></div><div><dt>p95</dt><dd>${Math.round(last(r).services.payments.p95_ms)}<small>ms</small></dd></div></dl>
    <button class="primary" data-go="incident">Take INC-${n} ${icon("arrow", 17)}</button></article>`; };

const launch = () => `<div class="board"><h1>Two incidents are open</h1>
  <p class="muted">Talk through the evidence with Spectre. It can propose a fix; only your click applies it.</p>
  <div class="lanes">${lane(1)}${lane(2)}</div>
  <div class="also"><button class="secondary" data-go="incident">${icon("play", 17)}Guided demo · no microphone</button>
  <button class="secondary" data-go="evals">${icon("evals", 17)}15 evaluation cases</button></div></div>`;

function map(r) {
  const s = last(r), label = { "api-gateway": "api-gateway", checkout: "checkout", payments: "payments", database: "database" };
  return `<ol class="map">${SERVICES.map((n, i) => { const m = s.services[n];
    return `<li class="node ${m.status}"><header><b>${label[n]}</b><em>${m.status}</em></header>
      <div class="spark" title="p95 latency">${chart([{ name: n, cls: "s1", values: r.history.map(h => h.services[n].p95_ms) }], { w: 160, h: 44, max: 800, axis: false })}</div>
      <p class="mono">${Math.round(m.rps)} rps · ${Math.round(m.error_pct)}% · p95 ${Math.round(m.p95_ms)} ms</p>
      ${n === "payments" ? `<p class="pool mono">pool ${Math.round(s.pool_in_use)}/${s.pool_size} · ${Math.round(s.pool_waiting)} waiting</p>` : ""}</li>
    ${i < 3 ? `<li class="link ${s.services[SERVICES[i + 1]].error_pct > 1 ? "failing" : ""}" aria-hidden="true"><span></span><small>${s.services[SERVICES[i + 1]].error_pct > 1 ? "←" : "→"}</small></li>` : ""}`; }).join("")}</ol>`;
}

function stack(r) {
  const t = r.history.map(s => s.tick), one = (name, values) => [{ name, cls: "s1", values }];
  const rows = [["Error rate", `${r.errors}%`, series(r, "error_pct"), { unit: "%", max: 60 }],
    ["p95 latency", `${Math.round(last(r).services.payments.p95_ms)} ms`, series(r, "p95_ms"), { max: 800 }],
    ["Pool queue", `${Math.round(last(r).pool_waiting)} req`, one("pool queue", r.history.map(s => s.pool_waiting)), {}],
    ["Gateway requests", `${Math.round(last(r).services["api-gateway"].rps)} rps`, one("gateway rps", r.history.map(s => s.services["api-gateway"].rps)), { max: 800 }]];
  return `<section class="signals" aria-label="Signals"><header><h2>Signals</h2>${legend}</header>${rows.map(([n, v, sr, o]) =>
    `<figure><figcaption><span>${n}</span><b class="mono">${v}</b></figcaption>${chart(sr, { w: 420, h: 108, ticks: t, marks: marks(r), ...o })}</figure>`).join("")}</section>`;
}

const incident = () => { const r = run(), opened = state() === "pending" ? "diff" : "logs";
  return `<div class="ops"><div class="centre">
    <section aria-label="System map"><header><h2>System map</h2><span class="muted">requests →  ·  failures ←</span></header>${map(r)}</section>
    <ol class="track" aria-label="Timeline">${timeline(r)}</ol>
    <section class="evidence"><header><div class="tabs" role="tablist">${[["logs", "Logs"], ["diff", "Deploy diff"]].map(([k, l]) =>
      `<button role="tab" data-tab="${k}" aria-selected="${k === opened}">${l}</button>`).join("")}</div>${state() === "pending" ? `<span class="opened">${icon("tool", 14)}opened by Spectre</span>` : ""}</header>
      <ul class="logs" data-panel="logs" ${opened === "logs" ? "" : "hidden"}>${logRows(r)}</ul>
      <div data-panel="diff" class="${state() === "pending" ? "touched" : ""}" ${opened === "diff" ? "" : "hidden"}>${diff}</div></section></div>${stack(r)}</div>`; };

const evals = () => { const e = evalsBody();
  return `<div class="record"><div class="sources">${e.sources.map(([t, note, body]) => `<section><h2>${t}</h2><p class="figure">${body || "—<em>nothing measured here</em>"}</p><p class="muted">${note}</p></section>`).join("")}</div>
  <div class="split"><div><table><thead><tr><th>Outcome</th><th>Case</th><th class="num">Inc.</th><th class="num">Checks</th></tr></thead><tbody>${e.rows}</tbody></table></div><aside id="detail">${e.detail(e.first)}</aside></div></div>`; };

const deck = () => { const vs = voiceState(), card = approval();
  return `<footer class="deck ${vs} ${card ? "withcard" : ""}" aria-label="Voice command deck">
    <div class="control">${session()}<span class="vstate">${VOICE[vs][0]}</span></div>
    <div class="signal">${bars(70)}<div class="talk">${transcript() || `<p class="hint">Start a session and say <b>“What broke?”</b> or <b>“Did the last deploy change anything?”</b></p>`}</div></div>
    ${card}</footer>`; };

boot(() => {
  const s = state();
  $("#app").innerHTML = `<div class="shell">${side()}${topbar()}<div class="work"><main>${s === "launch" ? launch() : s === "evals" ? evals() : incident()}</main>${s === "evals" ? "" : deck()}</div></div>${switcher("a")}`;
  const talk = $(".talk"); if (talk) talk.scrollTop = talk.scrollHeight;
});
