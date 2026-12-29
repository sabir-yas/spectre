/* Shared by both prototypes: icons, charts, routing and the parts whose content is the same.
 * Layout and identity live in a.js/a.css and b.js/b.css. Nothing here talks to a server. */
const D = window.DATA;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const params = new URLSearchParams(location.search);

// One family: 24px grid, 1.6 stroke, round joins.
const PATHS = {
  incidents: "M12 3 2.5 20h19L12 3Zm0 6.5v5m0 3v.01", overview: "M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z",
  logs: "M4 6h16M4 12h16M4 18h10", diff: "M7 3v12m0 0-3-3m3 3 3-3M17 21V9m0 0-3 3m3-3 3 3",
  timeline: "M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z", evals: "M9 11l3 3 8-9M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h11",
  collapse: "M4 4h16v16H4zM9 4v16", play: "M7 4v16l13-8z", pause: "M8 5v14M16 5v14",
  mic: "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3", stop: "M7 7h10v10H7z",
  shield: "M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6l-8-3Z", arrow: "M5 12h14m-6-6 6 6-6 6", check: "M5 12l5 5 9-10",
  cross: "M6 6l12 12M18 6 6 18", chev: "m9 6 6 6-6 6", dot: "M12 11.5v1", tool: "M14 7a4 4 0 0 0 5 5l-8 8a2 2 0 0 1-3-3l8-8a4 4 0 0 0-2-2Z",
};
const icon = (n, size = 20) => `<svg class="i" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[n]}"/></svg>`;
// The mark: a signal that fades as it goes, a trace left by something that passed.
const logo = (size = 24) => `<svg class="logo" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">
  <rect x="2" y="9" width="3" height="6" rx="1.5"/><rect x="7" y="3" width="3" height="18" rx="1.5"/>
  <rect x="12" y="6" width="3" height="12" rx="1.5" opacity=".62"/><rect x="17" y="9" width="3" height="6" rx="1.5" opacity=".34"/>
  <rect x="21.5" y="11" width="1.5" height="2" rx=".75" opacity=".2"/></svg>`;

const clock = tick => {
  const s = 9 * 3600 - 180 + tick * 2;
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(v => String(v).padStart(2, "0")).join(":");
};
const SERVICES = ["api-gateway", "checkout", "payments", "database"];
const STATES = ["launch", "incident", "pending", "recovery", "evals"];
const state = () => STATES.includes(location.hash.slice(1)) ? location.hash.slice(1) : "launch";
const run = () => D.incident1[{ incident: "critical", pending: "pending", recovery: "recovery" }[state()] || "critical"];
const last = r => r.history.at(-1);
let voice = params.get("voice") || "";
const voiceState = () => voice || { launch: "idle", incident: "listening", pending: "speaking", recovery: "listening", evals: "idle" }[state()];

/** Line chart with a labelled axis. series: [{name, values, cls}] on ONE scale. */
const CHARTS = [];
function chart(series, options = {}) {
  const i = CHARTS.push([series, options]) - 1;
  return `<svg class="chart" data-chart="${i}" role="img" aria-label="${series.map(s => `${s.name} now ${Math.round(s.values.at(-1))}${options.unit || ""}`).join(", ")}"></svg>`;
}
function paint() {
  for (const el of $$("[data-chart]")) {
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) continue;
    el.setAttribute("viewBox", `0 0 ${width} ${height}`);
    el.innerHTML = drawing(...CHARTS[el.dataset.chart], width, height);
  }
}
function drawing(series, { unit = "", max, ticks, marks = [], axis = true }, w, h) {
  const n = series[0].values.length, top = max ?? Math.ceil(Math.max(...series.flatMap(s => s.values), 1) / 10) * 10;
  const L = axis ? 42 : 0, R = axis ? 12 : 0, B = axis ? 20 : 2, T = 6;
  const x = i => L + i * (w - L - R) / (n - 1), y = v => T + (1 - v / top) * (h - T - B);
  const grid = axis ? [0, .5, 1].map(f => `<line class="grid" x1="${L}" x2="${w - R}" y1="${y(top * f)}" y2="${y(top * f)}"/>
    <text x="${L - 6}" y="${y(top * f) + 4}" text-anchor="end">${Math.round(top * f)}${unit}</text>`).join("") : "";
  const times = axis && ticks ? [0, .5, 1].map(f => `<text x="${x((n - 1) * f)}" y="${h - 4}" text-anchor="${f ? f < 1 ? "middle" : "end" : "start"}">${clock(ticks[Math.round((n - 1) * f)]).slice(0, 5)}</text>`).join("") : "";
  const marked = marks.map(m => { const i = ticks.findIndex(t => t >= m.tick); return i < 0 ? "" :
    `<line class="mark" x1="${x(i)}" x2="${x(i)}" y1="${T}" y2="${h - B}"/><text class="marktext" x="${x(i) + 4}" y="${T + 10}">${m.label}</text>`; }).join("");
  const lines = series.map(s => `<polyline class="${s.cls}" points="${s.values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>`).join("");
  return grid + marked + lines + times;
}
const series = (r, field) => [
  { name: "payments", cls: "s1", values: r.history.map(s => s.services.payments[field]) },
  { name: "api-gateway", cls: "s2", values: r.history.map(s => s.services["api-gateway"][field]) },
];
const marks = r => r.events.filter(e => e.kind === "deploy" || e.kind === "approve")
  .map(e => ({ tick: e.tick, label: e.kind === "deploy" ? "deploy" : "approved" }));
const legend = `<span class="legend"><span><i class="s1"></i>payments</span><span><i class="s2"></i>api-gateway</span></span>`;

const METRICS = r => {
  const s = last(r), p = s.services.payments;
  return [["Charge error rate", r.errors, "%", "normal 0%", r.errors > 1], ["p95 latency", Math.round(p.p95_ms), "ms", "payments", p.p95_ms > 300],
    ["DB pool in use", Math.round(s.pool_in_use), `/ ${s.pool_size}`, "connections", s.pool_waiting > 0],
    ["Pool queue", Math.round(s.pool_waiting), "req", "waiting", s.pool_waiting > 0]];
};
const logRows = (r, n = 12) => r.logs.slice(-n).reverse().map(l =>
  `<li class="${l.level}"><time>${clock(l.tick)}</time><span class="lv">${l.level}</span><span class="svc">${l.service}</span><span class="msg">${l.message}</span></li>`).join("");
const timeline = r => r.events.map(e => `<li class="${e.kind}"><time>${clock(e.tick)}</time><p>${e.text}</p><span>${e.origin}</span></li>`).join("");
const diff = `<div class="diffview"><p>payments · v2.3.1 → v2.3.2 · config/database.env</p>
  <pre><span class="ctx">  DB_HOST          payments-db.internal</span><span class="del">- DB_POOL_SIZE     40</span><span class="add">+ DB_POOL_SIZE     4</span><span class="ctx">  DB_TIMEOUT_MS    500</span></pre></div>`;

const TOOL = (name, summary, detail) => `<details class="tool"><summary>${icon("tool", 14)}<code>${name}</code><span>${summary}</span>${icon("chev", 14)}</summary><pre>${detail}</pre></details>`;
function transcript() {
  const s = state(), r = D.incident1.critical;
  if (s === "launch" || s === "evals") return "";
  const open = `<div class="turn you"><b>You</b><p>What broke?</p></div>
    ${TOOL("inspect_incident", `critical · ${r.errors}%`, `errors ${r.errors}%\npool 4 / 4, ${Math.round(last(r).pool_waiting)} waiting\nlast deploy payments v2.3.2`)}
    <div class="turn agent"><b>Spectre</b><p>Payment charges are failing at ${r.errors} percent. Requests are queuing for database connections.</p></div>`;
  if (s === "incident") return open;
  const asked = `${open}<div class="turn you"><b>You</b><p>Did the deploy change anything? Fix it.</p></div>
    ${TOOL("show_diff", "opened deploy diff", "DB_POOL_SIZE 40 → 4")}
    ${TOOL("propose_rollback", "awaiting approval", "rollback to v2.3.1\nstatus: pending, needs a click")}
    <div class="turn agent"><b>Spectre</b><p>The deploy cut the pool from forty to four. I've proposed a rollback; it needs your click.</p></div>`;
  if (s === "pending") return asked;
  return `${asked}<div class="turn system"><p>Rollback approved by click</p></div><div class="turn you"><b>You</b><p>Is it done?</p></div>
    ${TOOL("inspect_incident", "recovering", `errors ${D.incident1.recovery.errors}%\nphase recovering`)}
    <div class="turn agent"><b>Spectre</b><p>Not yet. It's recovering, with errors down to ${D.incident1.recovery.errors} percent.</p></div>`;
}

const VOICE = {
  idle: ["Not connected", "Start voice session", "mic"], connecting: ["Connecting…", "Cancel", "stop"],
  listening: ["Listening", "End session", "stop"], speaking: ["Speaking", "End session", "stop"],
};
const bars = n => `<div class="wave ${voiceState()}" aria-hidden="true">${Array.from({ length: n }, (_, i) =>
  `<i style="--h:${(0.25 + 0.75 * Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37))).toFixed(2)};--d:${(i % 9) * 70}ms"></i>`).join("")}</div>`;
const session = () => { const [, label, i] = VOICE[voiceState()];
  return `<button class="session ${voiceState()}" data-session>${icon(i, 18)}<span>${label}</span></button>`; };
const approval = () => state() === "pending" ? `<section class="approval" aria-label="Approval required">
  <h3>${icon("shield", 16)}Approval required</h3>
  <dl><dt>Action</dt><dd>Roll back payments</dd><dt>Version</dt><dd>v2.3.2 → v2.3.1</dd><dt>Effect</dt><dd>one replica at a time</dd></dl>
  <div><button class="primary" data-go="recovery">Approve rollback</button><button data-go="incident">Cancel</button></div>
  <small>Only this button approves. Saying “yes” does not.</small></section>`
  : state() === "recovery" ? `<section class="approval recovering" aria-label="Rollback progress"><h3>${icon("check", 16)}Rolling back to v2.3.1</h3>
  <div class="steps" role="progressbar" aria-valuenow="3" aria-valuemax="4" aria-label="Replicas restored"><i></i><i></i><i></i><i class="todo"></i></div>
  <dl><dt>Progress</dt><dd>3 of 4 replicas restored</dd><dt>Approved</dt><dd>by click</dd></dl></section>` : "";

function evalsBody() {
  const rows = D.evals, count = o => rows.filter(r => r.outcome === o).length, fail = rows.find(r => r.outcome === "fail");
  const name = { pass: "Pass", fail: "Fail", inconclusive: "Inconclusive", not_measured: "Not measured" };
  const badge = o => `<span class="verdict ${o}">${icon(o === "pass" ? "check" : o === "fail" ? "cross" : "dot", 14)}${name[o]}</span>`;
  return { badge,
    sources: [["Live sessions", "Recorded ElevenLabs sessions", null], ["Scripted demo", "Fixed lines; says nothing about the agent", null],
      ["Fixtures", "Written to test the scorer, not an agent", `<strong>${count("pass")}</strong> of ${rows.length} passed<em>${count("fail")} failed · ${count("not_measured")} not measured</em>`]],
    rows: rows.map((r, i) => `<tr tabindex="0" ${r === fail ? 'aria-selected="true"' : ""} data-row="${i}"><td>${badge(r.outcome)}</td><td>${r.title}</td><td class="num">${r.incident}</td><td class="num">${r.checks.length}</td></tr>`).join(""),
    detail: r => `<h3>${r.title}</h3><ul class="checks">${r.checks.map(c => `<li>${badge(c.outcome)}<div><p>${c.text}</p><span>${c.reason}</span></div></li>`).join("")}</ul>`,
    first: fail };
}

function boot(render) {
  const draw = () => {
    document.body.dataset.state = state();
    CHARTS.length = 0;
    render();
    paint();
  };
  addEventListener("hashchange", () => { voice = ""; draw(); });
  document.addEventListener("click", e => {
    const t = e.target.closest("[data-go],[data-session],[data-collapse],[data-row],[data-voice],[data-tab]");
    if (!t) return;
    if (t.dataset.go) location.hash = t.dataset.go;
    else if ("session" in t.dataset) {
      if (voiceState() === "idle") { voice = "connecting"; draw(); setTimeout(() => { if (voice === "connecting") { voice = "listening"; draw(); } }, 900); }
      else { voice = "idle"; draw(); }
    } else if ("collapse" in t.dataset) document.body.classList.toggle("collapsed");
    else if (t.dataset.row) { $("#detail").innerHTML = evalsBody().detail(D.evals[t.dataset.row]); $$("[data-row]").forEach(r => r.setAttribute("aria-selected", r === t)); }
    else if (t.dataset.voice) { voice = t.dataset.voice; draw(); }
    else { $$("[data-tab]").forEach(b => b.setAttribute("aria-selected", b === t)); $$("[data-panel]").forEach(p => p.hidden = p.dataset.panel !== t.dataset.tab); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.matches("tr[data-row]")) e.target.click(); });
  if (innerWidth <= 1300) document.body.classList.add("collapsed");
  addEventListener("resize", paint);
  document.addEventListener("click", e => e.target.closest("[data-collapse]") && setTimeout(paint, 300));
  draw();
}
/** The switcher is part of the prototype, not the design. ?shot hides it. */
const switcher = other => params.has("shot") ? "" : `<div class="switcher" role="group" aria-label="Prototype controls">
  ${STATES.map(s => `<button data-go="${s}" aria-pressed="${s === state()}">${s}</button>`).join("")}<span></span>
  ${Object.keys(VOICE).map(v => `<button data-voice="${v}" aria-pressed="${v === voiceState()}">${v}</button>`).join("")}
  <a href="${other}.html${location.hash}">Direction ${other.toUpperCase()}</a></div>`;
