/* Drives a running deployment the way a visitor would: node scripts/smoke.mjs [url]
 * Uses no key and starts no voice session. */
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";

const base = (process.argv[2] ?? "http://localhost:8088").replace(/\/$/, "");
const browser = await chromium.launch();
// Only for a local rehearsal of the TLS setup, where Caddy signs its own certificate.
const options = { baseURL: base, ignoreHTTPSErrors: new URL(base).hostname === "localhost" };
const problems = [], outside = [];
const step = name => console.log(`ok  ${name}`);

try {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  page.on("console", m => { if (m.type() === "error" || /Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  page.on("pageerror", e => problems.push(e.message));
  page.on("request", r => { if (new URL(r.url()).host !== new URL(base).host) outside.push(r.url()); });

  const first = await page.goto("/");
  const headers = first.headers();
  assert.match(headers["content-security-policy"], /default-src 'self'.*frame-ancestors 'none'/);
  assert.equal(headers["referrer-policy"], "no-referrer");
  step("page and security headers");

  const created = page.waitForResponse(r => r.url().endsWith("/api/runs") && r.request().method() === "POST");
  await page.getByRole("button", { name: /Watch the guided demo/ }).first().click();
  const run = await (await created).json();
  const approve = page.getByRole("button", { name: "Approve rollback" });
  await approve.waitFor({ timeout: 40_000 });
  await approve.click();
  await page.locator('[data-testid=status][data-state^=recovered]').waitFor({ timeout: 60_000 });
  step("guided demo reaches recovery over the live stream");

  const stranger = await browser.newContext(options);
  assert.equal((await stranger.request.get(`/api/runs/${run.id}`)).status(), 404);
  assert.equal((await context.request.get(`/api/runs/${run.id}`)).status(), 200);
  assert.equal((await context.request.post("/api/runs", { headers: { origin: "https://evil.example" } })).status(), 403);
  step("runs answer only to their visitor, and cross-site writes are refused");

  for (const path of ["/api/docs", "/api/openapi.json", "/api/evals/traces"])
    assert.ok([404, 405].includes((await context.request.get(path)).status()), path);
  assert.equal((await context.request.post(`/api/runs/${run.id}/advance`, { headers: { origin: base } })).status(), 404);
  const examples = await (await context.request.get("/api/evals/results")).json();
  assert.equal(examples.recording, false);
  assert.ok(examples.results.every(r => r.source === "fixture"));
  step("no API description, test clock or recordings");

  // The voice SDK's own mechanisms, without a session: an audio worklet from a blob, and WebAssembly.
  assert.equal(await page.evaluate(async () => {
    const url = URL.createObjectURL(new Blob(["registerProcessor('x', class extends AudioWorkletProcessor { process() {} })"],
      { type: "application/javascript" }));
    await new AudioContext().audioWorklet.addModule(url);
    await WebAssembly.instantiate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]));
    return "allowed";
  }), "allowed");
  step("the policy allows the voice SDK's audio worklet");

  await page.goto("/evals");
  await page.getByText("curated synthetic examples").waitFor();
  await page.goto("/invite#not-a-real-invitation-token-000000");
  await page.getByText("not valid").waitFor();
  assert.ok(!page.url().includes("#"), "the token stays out of the address bar");
  step("evaluations and invitation pages");

  assert.deepEqual(outside, [], "no third-party requests");
  // The two refusals above show up as console errors; anything else is a real problem.
  assert.deepEqual(problems.filter(p => !/status of 404/.test(p)), []);
  step("no console errors, CSP violations or third-party requests");
} finally {
  await browser.close();
}
