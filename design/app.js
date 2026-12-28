/* Static mockup. Renders three recorded engine states; nothing here talks to a server. */
const { states, approvedAt, deployTicks } = window.SPECTRE;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const time = (tick, seconds = true) => new Date(Date.UTC(2000, 0, 1, 8, 57, tick * 2)).toISOString().slice(11, seconds ? 19 : 16);

const paths = {
  overview: "M2 2h5v5H2zM9 2h5v5H9zM2 9h5v5H2zM9 9h5v5H9z",
  graph: "M6 2h4v3H6zM6 11h4v3H6zM8 5v6",
  logs: "M3 4h10M3 8h10M3 12h6",
  diff: "M5 3v6M2 6h6M8 12h6",
  clock: "M8 2a6 6 0 100 12A6 6 0 008 2zM8 5v3l2 2",
  pause: "M5 3v10M11 3v10", play: "M5 3l8 5-8 5z",
  search: "M7 2.5a4.5 4.5 0 100 9 4.5 4.5 0 000-9zM10.5 10.5L14 14",
  mic: "M8 2a2 2 0 012 2v4a2 2 0 01-4 0V4a2 2 0 012-2zM4 8a4 4 0 008 0M8 12v2",
  chev: "M6 3l5 5-5 5",
  alert: "M8 2l6.5 11.5h-13zM8 6.5v3M8 11.6v.1",
  check: "M3 8.5l3 3 7-7",
  shield: "M8 2l5 2v4c0 3-2 5-5 6-3-1-5-3-5-6V4z",
  recover: "M13 8a5 5 0 11-1.6-3.7M13 2v3h-3",
  dot: "M8 6.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z",
};
const icon = (name, cls = "") => `<svg class="i ${cls}" viewBox="0 0 16 16" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const statusIcon = s => icon(s === "healthy" ? "check" : s === "recovering" ? "recover" : "alert");
/* Mark: a signal that breaks and resumes, offset like an afterimage. */
const logo = `<svg width="22" height="22" viewBox="0 0 22 22" fill="none" aria-hidden="true"><rect x=".5" y=".5" width="21" height="21" rx="5" stroke="#3F3F46"/><path d="M5 13h2.5l2-7 3 10 2-6H17" stroke="#FAFAFA" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 16.5h6" stroke="#A78BFA" stroke-width="1.6" stroke-linecap="round"/></svg>`;

const latest = run => run.history.at(-1);
const newReplicas = run => Math.round((40 - latest(run).pool_size) / 9);

/* ---------- conversation (illustrative wording; every number comes from the run) ---------- */
function summary(run) {
  const s = latest(run);
  return JSON.stringify({ phase: run.phase, health: run.health, errors: run.errors, version: run.version,
    pool: { size: s.pool_size, in_use: s.pool_in_use, waiting: s.pool_waiting },
    payments: s.services.payments, database: s.services.database }, null, 1);
}
const tool = (name, result, detail, open = false) => ({ name, result, detail, open });
const agent = (tick, text) => ({ who: "agent", tick, text });
const user = (tick, text) => ({ who: "user", tick, text });

function conversation(key) {
  const a = states.a, b = states.b, c = states.c, A = latest(a), C = latest(c);
  const first = [
    agent(236, "Spectre here. Ask me what broke."),
    user(238, "What broke?"),
    tool("inspect_incident", "critical · 47%", summary(a)),
    agent(240, `Payments is failing ${a.errors}% of charges with pool acquire timeouts, and checkout and the gateway are failing downstream. All ${A.pool_size} connections are in use with about ${Math.round(A.pool_waiting)} requests waiting. The database itself is healthy.`),
  ];
  if (key === "a") return first;
  const second = [...first,
    user(262, "Show me the deployment change."),
    tool("show_diff", "opened diff", "DB_POOL_SIZE   40 → 4"),
    agent(264, "v2.3.2 cut DB_POOL_SIZE from 40 to 4. The timing matches the failures, so I infer that is the cause."),
    user(268, "Roll it back."),
    tool("propose_rollback", "awaiting approval", '{\n "phase": "pending",\n "version": "2.3.2"\n}', key === "b"),
    agent(270, "I've proposed a rollback to v2.3.1. I can't approve it: that needs your click."),
  ];
  if (key === "b") return second;
  if (key === "d") return [...second, { who: "system", tick: approvedAt, text: "Rollback approved by click" }, agent(states.d.tick, "Recovered. No failed charges in the current window and all four replicas are on v2.3.1.")];
  if (key === "f") return [];
  return [...second,
    { who: "system", tick: approvedAt, text: "Rollback approved by click" },
    user(c.tick - 4, "How is it looking?"),
    tool("inspect_incident", `recovering · ${c.errors}%`, summary(c)),
    agent(c.tick, `Still recovering. Errors are down from 47% to ${c.errors}% and the pool is back to ${C.pool_size} of 40. p95 is still ${Math.round(C.services.payments.p95_ms)} ms because one replica is still starved. I wouldn't call it recovered yet.`),
  ];
}
const talkHtml = items => items.map(m => m.name
  ? `<details class="tool" ${m.open ? "open" : ""}><summary>${icon("chev", "chev")}<span>${m.name}</span><span class="res">${m.result}</span></summary><pre>${m.detail}</pre></details>`
  : m.who === "system"
    ? `<div class="msg"><span class="who">${icon("check")}${m.text} · ${time(m.tick)}</span></div>`
    : `<div class="msg ${m.who}"><span class="who"><b>${m.who === "agent" ? "Spectre" : "You"}</b><span class="mono">${time(m.tick)}</span></span><p>${m.text}</p></div>`).join("");

/* ---------- pieces ---------- */
function bars(count, height, width, seed) {
  let out = "";
  for (let i = 0; i < count; i++) {
    const envelope = Math.sin(Math.PI * (i + 1) / (count + 1));
    const h = Math.max(2, envelope * height * (0.35 + 0.65 * Math.abs(Math.sin(i * 1.7 + seed) * Math.cos(i * .53 + seed))));
    out += `<rect x="${i * width}" y="${(height - h) / 2}" width="${width * .5}" height="${h}" rx="${width * .25}" style="animation-delay:-${(i % 11) * .1}s"/>`;
  }
  return `<svg viewBox="0 0 ${count * width} ${height}" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
}

function spark(values, tone) {
  const max = Math.max(...values, 1), min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * 100},${20 - ((v - min) / (max - min || 1)) * 18}`).join(" ");
  return `<svg class="${tone}" viewBox="0 0 100 22" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="var(--tone)" stroke-width="1.5" vector-effect="non-scaling-stroke"/></svg>`;
}

function metrics(run) {
  const h = run.history.slice(-200), s = latest(run), p = s.services.payments;
  const tone = bad => bad ? (run.phase === "recovering" ? "recovering" : "critical") : "healthy";
  const cards = [
    ["Charge error rate", run.errors, "%", h.map(x => x.services.payments.error_pct), tone(run.errors > 0)],
    ["p95 latency · payments", Math.round(p.p95_ms), "ms", h.map(x => x.services.payments.p95_ms), tone(p.p95_ms > 250)],
    ["DB pool in use", `${s.pool_in_use}`, `/ ${s.pool_size}`, h.map(x => x.pool_in_use / x.pool_size), tone(s.pool_in_use / s.pool_size > .8)],
    ["Pool queue", Math.round(s.pool_waiting), "req", h.map(x => x.pool_waiting), tone(s.pool_waiting > 0)],
    ["Gateway requests", Math.round(s.services["api-gateway"].rps), "rps", h.map(x => x.services["api-gateway"].rps), "healthy"],
  ];
  return cards.map(([label, value, unit, series, t]) => `<div class="metric ${t}"><span class="label">${label}</span><span class="value">${value}<small>${unit}</small></span>${spark(series, t)}</div>`).join("");
}

function graph(run, selected) {
  const s = latest(run), bad = newReplicas(run);
  const node = (name, extra = "") => {
    const m = s.services[name];
    const state = run.phase === "recovering" && m.status !== "healthy" ? "recovering" : m.status;
    return `<button class="node ${state}" data-node="${name}" aria-pressed="${name === selected}"><b>${name}${name === "payments" && run.phase !== "recovered" ? `<span class="root">suspected root cause</span>` : ""}</b><span class="state">${statusIcon(state)}${state}</span>
      <span class="stats"><span><em>err</em> ${m.error_pct}%</span><span><em>p95</em> ${Math.round(m.p95_ms)}ms</span><span><em>rps</em> ${Math.round(m.rps)}</span>${extra}</span></button>`;
  };
  const edge = (to, text) => {
    const flow = `<i class="flow" aria-hidden="true"></i>`;
    const m = s.services[to];
    const tone = m.error_pct >= 25 ? "critical" : m.error_pct > 0 ? "degraded" : "";
    return `<div class="edge ${tone}">${flow}<span>↓ ${text}</span>${m.error_pct > 0 ? `<span class="fail">↑ 503 · ${m.error_pct}%</span>` : ""}</div>`;
  };
  const poolTone = s.pool_waiting > 20 ? "critical" : s.pool_waiting > 0 ? "degraded" : "";
  return node("api-gateway") + edge("checkout", "POST /charge")
    + node("checkout") + edge("payments", "charge")
    + node("payments", `<span class="replicas" title="${bad} of 4 replicas on v2.3.2">${[0, 1, 2, 3].map(i => `<i class="${i < bad ? "bad" : ""}"></i>`).join("")}<em>${4 - bad}/4 ok</em></span>`)
    + `<div class="edge ${poolTone}"><i class="flow" aria-hidden="true"></i><span>pool ${s.pool_in_use}/${s.pool_size}${s.pool_waiting ? ` · ${Math.round(s.pool_waiting)} waiting` : ""}</span></div>`
    + node("database");
}

/* ---------- charts: three measures, three axes, one time scale and crosshair ---------- */
function drawCharts(run) {
  const host = $("#charts");
  if (!host || !host.clientWidth) return;
  const W = host.clientWidth, H = host.clientHeight, left = 36, right = 74;
  const end = run.tick, begin = end - 240;
  const data = run.history.filter(d => d.tick >= begin);
  const x = t => left + (t - begin) / 240 * (W - left - right);
  const panels = [
    { title: "Error rate", unit: "%", max: 50, ticks: [0, 25, 50], lines: [["gateway", "var(--series-gateway)", d => d.services["api-gateway"].error_pct], ["payments", "var(--series-payments)", d => d.services.payments.error_pct]] },
    { title: "p95 latency", unit: "ms", max: 800, ticks: [0, 400, 800], guide: [500, "acquire timeout"], lines: [["gateway", "var(--series-gateway)", d => d.services["api-gateway"].p95_ms], ["payments", "var(--series-payments)", d => d.services.payments.p95_ms]] },
    { title: "DB connections", unit: "", max: 44, ticks: [0, 20, 40], lines: [["pool size", "var(--text-3)", d => d.pool_size, "4 3"], ["in use", "var(--series-payments)", d => d.pool_in_use]] },
  ];
  const axis = 18, gap = 6, ph = (H - axis) / 3;
  let svg = "";
  panels.forEach((p, i) => {
    const top = i * ph + 24, bottom = (i + 1) * ph - gap;
    const y = v => bottom - v / p.max * (bottom - top);
    svg += `<text class="title" x="12" y="${i * ph + 11}">${p.title}${p.unit ? ` (${p.unit})` : ""}</text>`;
    for (const v of p.ticks) svg += `<line x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}" stroke="var(--border)"/><text x="${left - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`;
    if (p.guide) svg += `<line x1="${left}" x2="${W - right}" y1="${y(p.guide[0])}" y2="${y(p.guide[0])}" stroke="var(--border-strong)" stroke-dasharray="2 3"/><text x="${W - right - 4}" y="${y(p.guide[0]) + 11}" text-anchor="end">${p.guide[1]} ${p.guide[0]}</text>`;
    const ends = [];
    for (const [name, color, get, dash] of p.lines) {
      const d = data.map((s, k) => k ? `H${x(s.tick)}V${y(get(s))}` : `M${x(s.tick)},${y(get(s))}`).join("");
      svg += `<path d="${d}" fill="none" stroke="${color}" stroke-width="${dash ? 1.5 : 2}" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
      ends.push({ name, color, y: y(get(data.at(-1))) });
    }
    ends.sort((a, b) => a.y - b.y);
    ends.forEach((e, k) => { if (k && e.y - ends[k - 1].y < 11) e.y = ends[k - 1].y + 11; });
    for (const e of ends) svg += `<rect x="${W - right + 5}" y="${e.y - 1}" width="7" height="2" fill="${e.color}"/><text x="${W - right + 15}" y="${e.y + 3}">${e.name}</text>`;
  });
  const marker = (tick, label, color) => tick < begin ? "" :
    `<line x1="${x(tick)}" x2="${x(tick)}" y1="14" y2="${H - axis}" stroke="${color}" stroke-opacity=".55" stroke-dasharray="3 3"/>${label ? `<text x="${Math.max(x(tick) + 4, 120)}" y="11" style="fill:${color}">${label}</text>` : ""}`;
  deployTicks.forEach((t, i) => (svg += marker(t, i ? "" : "▲ deploy v2.3.2", "var(--warning)")));
  if (run.phase === "recovering") svg += marker(approvedAt, "▼ rollback", "var(--healthy)");
  for (let t = Math.ceil(begin / 60) * 60; t <= end; t += 60) svg += `<text x="${x(t)}" y="${H - 4}" text-anchor="middle">${time(t, false)}</text>`;
  svg += `<line id="hair" y1="14" y2="${H - axis}" stroke="var(--text-2)" visibility="hidden"/>`;
  host.innerHTML = `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="img" aria-label="Error rate, p95 latency and database connections from ${time(begin)} to ${time(end)}. Arrow keys move the cursor.">${svg}</svg><div id="tip" hidden></div>`;

  let index = data.length - 1;
  const show = i => {
    index = Math.max(0, Math.min(data.length - 1, i));
    const d = data[index], hair = $("#hair"), tip = $("#tip");
    hair.setAttribute("x1", x(d.tick)); hair.setAttribute("x2", x(d.tick)); hair.setAttribute("visibility", "visible");
    tip.hidden = false;
    tip.innerHTML = `${time(d.tick)}<br><i style="--c:var(--series-payments)"></i>payments ${d.services.payments.error_pct}% · ${Math.round(d.services.payments.p95_ms)}ms<br><i style="--c:var(--series-gateway)"></i>gateway ${d.services["api-gateway"].error_pct}% · ${Math.round(d.services["api-gateway"].p95_ms)}ms<br>pool ${d.pool_in_use}/${d.pool_size} · ${Math.round(d.pool_waiting)} waiting`;
    tip.style.top = "18px";
    tip.style.left = `${x(d.tick) > W / 2 ? x(d.tick) - tip.offsetWidth - 10 : x(d.tick) + 10}px`;
  };
  const chart = $("svg", host);
  const hide = () => { $("#tip").hidden = true; $("#hair").setAttribute("visibility", "hidden"); };
  chart.onpointermove = e => show(Math.round((e.offsetX - left) / (W - left - right) * 240 + begin - data[0].tick));
  chart.onpointerleave = chart.onblur = hide;
  chart.onfocus = () => show(index);
  chart.onkeydown = e => { const step = { ArrowLeft: -5, ArrowRight: 5 }[e.key]; if (step) { e.preventDefault(); show(index + step); } };
}

/* ---------- evidence tabs ---------- */
function evidence(key, tab, query) {
  const run = states[key];
  if (tab === "diff") return `<div class="difffile">${icon("diff")}<span>payments · v2.3.1 → v2.3.2</span><span class="faint">${time(deployTicks[0])} · 1 line</span></div>
    <div class="line del"><span>1</span><span></span><span>−</span><code>DB_POOL_SIZE=40</code></div>
    <div class="line add"><span></span><span>1</span><span>+</span><code>DB_POOL_SIZE=4</code></div>
    <p class="note">Split across 4 replicas, each drops from 10 connections to 1. Failures grew as each replica took the new version, reaching 47% when the last one did at ${time(deployTicks[3], false)}.</p>`;
  if (tab === "timeline") {
    const rows = run.events.map(e => {
      const [at, ...rest] = e.split("  "), text = rest.join("  ");
      const origin = /requested/.test(text) ? "voice" : /approved/.test(text) ? "click" : "system";
      return `<div class="event"><time>${at}</time>${icon(/restored|approved/.test(text) ? "check" : /reached/.test(text) ? "alert" : "dot")}<span>${text}</span><span class="badge">${origin}</span></div>`;
    });
    return rows.join("");
  }
  const lines = run.logs.slice(-60).reverse().filter(l => `${l.service} ${l.message}`.toLowerCase().includes(query.toLowerCase()));
  const hit = text => query ? text.replace(new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig"), "<mark>$&</mark>") : text;
  return lines.map(l => `<div class="row"><span class="faint">${time(l.tick)}</span><span class="muted">${hit(l.service)}</span><span class="${l.level}">${l.level}</span><span>${hit(l.message)}</span></div>`).join("")
    || `<div class="row"><span></span><span class="faint">No matching lines</span></div>`;
}

function report(run) {
  const before = run.history.find(d => d.tick < deployTicks[0]) || run.history[0];
  const peak = states.a.history.at(-1), now = latest(run);
  const rows = [["Charge error rate", d => `${d.services.payments.error_pct}%`], ["p95 · payments", d => `${Math.round(d.services.payments.p95_ms)}ms`], ["DB pool size", d => d.pool_size]];
  return `<section class="report" aria-label="Incident summary"><div><h2>${icon("check")}Recovered</h2><p>v2.3.2 cut the DB pool from 40 to 4. Rolling back restored it; no failures remain.</p></div>
    <table><tr><th></th><th>Before</th><th>Incident</th><th>After</th></tr>${rows.map(([n, f]) => `<tr><th>${n}</th><td>${f(before)}</td><td class="bad">${f(peak)}</td><td class="good">${f(now)}</td></tr>`).join("")}</table>
    <button class="btn primary" data-go="a">${icon("recover")}Run again</button></section>`;
}

function approvalCard(run, stale) {
  if (run.phase === "pending") return `<section class="approval" aria-label="Approval required"><h3>${icon("shield")}Approval required</h3>
    <dl><dt>Action</dt><dd>Roll back payments</dd><dt>Version</dt><dd>v2.3.2 → v2.3.1</dd><dt class="extra">Effect</dt><dd class="extra">pool 4 → 40, one replica at a time</dd></dl>
    <div class="actions"><button class="btn primary" data-go="c" ${stale ? "disabled" : ""}>Approve rollback</button><button class="btn" data-go="a">Cancel</button></div>
    <small>Only this button approves. Saying “yes” does not.</small></section>`;
  if (run.phase === "recovering") {
    const done = 4 - newReplicas(run);
    return `<section class="approval progress" aria-label="Rollback progress"><h3>${icon("recover")}Rolling back to v2.3.1</h3>
      <div class="bar">${[0, 1, 2, 3].map(i => `<i class="${i < done ? "done" : ""}"></i>`).join("")}</div>
      <dl><dt>Replicas</dt><dd>${done} of 4 restored</dd><dt>Approved</dt><dd>${time(approvedAt)} by click</dd></dl></section>`;
  }
  return "";
}

/* ---------- page ---------- */
const defaults = { a: ["logs", "overview", "payments"], b: ["diff", "evidence", "payments"], c: ["timeline", "voice", "payments"], d: ["timeline", "overview", "payments"], e: ["logs", "overview", "payments"], f: ["logs", "voice", "payments"] };
let key, tab, selected, paused = false;

const VOICE = {
  idle: ["Idle", "Start a session or play the demo"], connecting: ["Connecting", "Opening audio"],
  listening: ["Listening", "Mic on"], thinking: ["Thinking", "Running tools"],
  speaking: ["Speaking", "Spectre is talking"], error: ["Voice unavailable", "Manual mode and demo still work"],
};
const VOICE_BY_STATE = { a: "speaking", b: "thinking", c: "speaking", d: "idle", e: "listening", f: "error" };
function stage(key, demoLabel) {
  const v = new URLSearchParams(location.search).get("voice") || VOICE_BY_STATE[key];
  const live = !["idle", "error"].includes(v);
  return `<div class="stage v-${v}"><div class="orb" aria-hidden="true">${icon(v === "error" ? "alert" : "mic")}</div>
    <div class="stagetext"><b role="status">${VOICE[v][0]}</b><span>${VOICE[v][1]}</span></div>
    <div class="wave">${bars(48, 36, 6, key.charCodeAt(0))}</div>
    <button class="btn start">${icon("mic")}${live ? "End voice session" : v === "error" ? "Retry voice session" : "Start voice session"}</button>
    <button class="btn demo" data-demo>${icon("play")}${demoLabel}<small>scripted · no mic</small></button></div>`;
}
function controls(demoLabel) {
  return `<div class="controls"><button class="btn mic" aria-label="End voice call">${icon("mic")}</button>
    <button class="btn demo" data-demo>${icon("play")}${demoLabel}<small>scripted · no mic</small></button></div>`;
}

function render() {
  const run = states[key], talk = conversation(key);
  const last = talk.filter(m => m.who === "agent").at(-1) || { text: "Live voice is unavailable. Manual mode and the scripted demo still work." };
  const voiceState = new URLSearchParams(location.search).get("voice") || VOICE_BY_STATE[key];
  const stale = key === "e";
  const health = run.phase === "recovered" ? "healthy" : run.phase === "recovering" ? "recovering" : "critical";
  const demoLabel = { b: "Continue demo", c: "Replay demo" }[key] || "Play guided demo";
  $("#app").className = stale ? "stale" : "live";
  $("#app").innerHTML = `
  <header class="top">
    <span class="brand">${logo}spectre</span>
    <span class="crumb">/ <b>sandbox</b> / INC-0001</span>
    <span class="synthetic">SYNTHETIC</span><span class="spacer"></span>
    <span class="conn ${stale ? "degraded" : ""}"><i class="dot"></i><span>${stale ? "Reconnecting" : "Live"} · seq ${run.seq.toLocaleString("en-US")}</span></span>
    <div class="clock"><span class="time">${time(run.tick)}</span><span>${paused ? "paused" : "5×"}</span><button data-pause aria-pressed="${paused}" aria-label="${paused ? "Resume" : "Pause"} simulation">${icon(paused ? "play" : "pause")}<span class="word">${paused ? "Resume" : "Pause"}</span></button></div>
  </header>
  <nav aria-label="Sections">${[["overview", "Overview"], ["logs", "Logs"], ["diff", "Deploy diff"], ["clock", "Timeline"]].map(([i, label], n) =>
    `<button aria-label="${label}" title="${label}" data-nav="${["overview", "logs", "diff", "timeline"][n]}" aria-current="${n === 0}">${icon(i)}</button>`).join("")}</nav>
  <main>
    <div class="incident"><span class="badge ${health}">${statusIcon(health)}SEV-1 · ${{ healthy: "Resolved", recovering: "Recovering", critical: "Critical" }[health]}</span>
      <h1>Payment failures</h1><p>payments v${run.version} · started ${time(deployTicks[0], false)} · ${Math.floor((run.tick - deployTicks[0]) * 2 / 60)}m ago</p></div>
    <div class="mobiletabs" role="tablist">${["overview", "evidence", "voice"].map(v => `<button role="tab" data-view="${v}" aria-selected="${document.body.dataset.view === v}">${v[0].toUpperCase() + v.slice(1)}</button>`).join("")}</div>
    ${stale ? `<div class="banner degraded" role="alert">${icon("alert")}<b>Disconnected.</b> Showing data from ${time(run.tick)}. Reconnecting, attempt 3. Actions are disabled until the server state is restored.</div>` : ""}
    ${run.phase === "recovered" ? report(run) : ""}
    <section class="strip" aria-label="Live metrics">${metrics(run)}</section>
    <div class="middle">
      <section class="panel chartpanel"><header><h2>Telemetry</h2><span class="faint mono">last 8 min</span><span class="legend"><span><i style="--c:var(--series-payments)"></i>payments</span><span><i style="--c:var(--series-gateway)"></i>api-gateway</span></span></header><div id="charts"></div></section>
      <section class="panel graphpanel"><header><h2>Dependencies</h2><span class="legend">↓ requests · ↑ failures</span></header><div class="graph">${graph(run, selected)}</div></section>
    </div>
    <section class="panel evidence"><header><div class="tabs" role="tablist">${[["logs", "Logs"], ["diff", "Deploy diff"], ["timeline", "Timeline"]].map(([id, label]) =>
      `<button role="tab" data-tab="${id}" aria-selected="${tab === id}">${icon(id === "timeline" ? "clock" : id)}${label}</button>`).join("")}</div>
      ${tab === "logs" ? `<label class="search">${icon("search")}<input id="q" type="search" placeholder="Filter logs" aria-label="Filter logs"></label>` : ""}</header>
      <div class="tabbody" role="tabpanel">${evidence(key, tab, "")}</div></section>
  </main>
  <aside aria-label="Voice assistant">
    <div class="voicehead"><h2>Spectre voice</h2><span class="faint">ElevenLabs</span><span class="spacer"></span><span class="badge ${voiceState === "error" ? "critical" : voiceState === "idle" ? "" : "healthy"}">${voiceState === "error" ? "Unavailable" : voiceState === "idle" ? "Offline" : "Connected"}</span></div>
    ${stage(key, demoLabel)}
    <div class="talk">${talkHtml(talk)}</div>
    ${approvalCard(run, stale)}
  </aside>
  <div class="dock"><div class="said">${bars(9, 20, 5, 3)}<p>${last.text}</p></div>${approvalCard(run, stale)}${controls(demoLabel)}</div>`;

  drawCharts(run);
  document.documentElement.style.setProperty("--dock", `${$(".dock").offsetHeight + 8}px`);
  const scroller = $(".talk");
  scroller.scrollTop = scroller.scrollHeight;
  // On a phone the page itself scrolls, so bring the newest message into view.
  if (matchMedia("(max-width:700px)").matches) scrollTo(0, document.body.dataset.view === "voice" ? document.body.scrollHeight : 0);
  $$("#switcher button").forEach(b => b.setAttribute("aria-pressed", b.dataset.state === key));
}

function go(next) {
  key = next;
  [tab, document.body.dataset.view, selected] = defaults[key];
  history.replaceState(null, "", `${location.search}#${key}`);
  render();
}

document.addEventListener("click", e => {
  const el = e.target.closest("button");
  if (!el) return;
  const d = el.dataset;
  if (d.state || d.go) go(d.state || d.go);
  else if (d.demo !== undefined) go({ a: "b", b: "b", c: "a" }[key]); // never approves for you
  else if (d.tab) { tab = d.tab; render(); $(`[data-tab="${tab}"]`).focus(); }
  else if (d.view) { document.body.dataset.view = d.view; render(); }
  else if (d.node) { selected = d.node; render(); $(`[data-node="${selected}"]`).focus(); }
  else if (d.nav) { if (d.nav !== "overview") tab = d.nav; render(); }
  else if (d.pause !== undefined) { paused = !paused; render(); $("[data-pause]").focus(); }
  if (d.demo !== undefined && key === "b") $(".approval .primary")?.focus();
});
document.addEventListener("input", e => { if (e.target.id === "q") $(".tabbody").innerHTML = evidence(key, "logs", e.target.value); });
document.addEventListener("keydown", e => { if (e.target.tagName !== "INPUT" && "123456".includes(e.key)) go("abcdef"[e.key - 1]); });
addEventListener("resize", () => drawCharts(states[key]));

document.body.classList.toggle("clean", new URLSearchParams(location.search).has("clean"));
document.fonts.ready.then(() => go("abcdef".includes(location.hash[1] || "-") ? location.hash[1] : "a"));
