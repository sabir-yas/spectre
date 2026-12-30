import { expect, test, type Page } from "@playwright/test";
import type { MockControls, Tools } from "../lib/voice";
import { advance, approve, button, connection, evidence, start } from "./helpers";

const stage = (page: Page) => page.getByTestId("stage");
const voice = <K extends keyof MockControls>(page: Page, method: K, ...args: Parameters<MockControls[K]>) =>
  page.evaluate(([name, values]) => (window.spectreVoice![name as K] as (...a: unknown[]) => void)(...values as unknown[]),
    [method, args] as const);
const call = (page: Page, tool: keyof Tools, params?: object) =>
  page.evaluate(([name, value]) => window.spectreTools![name as keyof Tools](value as object), [tool, params] as const);
async function connect(page: Page) {
  const id = await start(page);
  await button(page, "Start voice session").click();
  await expect(stage(page)).toHaveAttribute("data-state", "listening");
  return id;
}
const barHeights = (page: Page) => page.getByTestId("wave").locator("rect")
  .evaluateAll(bars => bars.map(bar => Number(bar.getAttribute("height"))));

test("each voice state is distinct and follows the session", async ({ page }) => {
  await start(page);
  await expect(stage(page)).toHaveAttribute("data-state", "idle");
  await button(page, "Start voice session").click();
  await expect(stage(page)).toHaveAttribute("data-state", "connecting");
  await expect(stage(page)).toHaveAttribute("data-state", "listening");
  await voice(page, "say", "you", "What broke?");
  await expect(stage(page)).toHaveAttribute("data-state", "thinking");
  await voice(page, "speaking", true);
  await expect(stage(page)).toHaveAttribute("data-state", "speaking");
  await voice(page, "fail");
  await expect(stage(page)).toHaveAttribute("data-state", "error");
  await expect(button(page, "Retry voice session")).toBeVisible();
});

test("the waveform follows real audio levels and is flat without them", async ({ page }) => {
  await connect(page);
  expect(Math.max(...await barHeights(page))).toBe(2);
  await voice(page, "level", 0.8);
  await expect.poll(async () => Math.max(...await barHeights(page))).toBeGreaterThan(20);
  await button(page, "End voice session").click();
  await expect.poll(async () => Math.max(...await barHeights(page))).toBe(2);
});

test("reduced motion keeps the waveform still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await connect(page);
  await voice(page, "level", 0.8);
  await page.waitForTimeout(300);
  expect(Math.max(...await barHeights(page))).toBe(2);
});

test("only real transcripts and tool calls appear, and tools drive the dashboard", async ({ page }) => {
  await connect(page);
  const talk = page.getByRole("list", { name: "Conversation", includeHidden: true });
  await expect(talk.locator(".msg, .tool")).toHaveCount(0);
  await voice(page, "say", "you", "Show me the payment errors");
  await expect(talk).toContainText("Show me the payment errors");

  await call(page, "show_logs", { service: "payments", query: "PoolTimeout" });
  await expect(page.getByRole("searchbox", { name: "Search logs", includeHidden: true })).toHaveValue("PoolTimeout");
  await expect(page.getByRole("region", { name: "Evidence" })).toHaveClass(/agent-focus/);
  await expect(evidence(page)).not.toContainText("POST /charge");
  await expect(talk.locator(".tool.done")).toContainText("show_logs");

  await call(page, "show_diff");
  await expect(evidence(page)).toContainText("DB_POOL_SIZE=4");

  await call(page, "inspect_incident", { service: "database" });
  await expect(page.getByTestId("node-database")).toHaveClass(/agent-focus/);

  // Parameters are model output: junk is ignored, not executed or echoed into the filter.
  await call(page, "show_logs", { service: "nope", query: 5 });
  await expect(page.getByRole("searchbox", { name: "Search logs", includeHidden: true })).toHaveValue("");

  await call(page, "propose_rollback");
  await expect(page.getByRole("region", { name: "Approval required" })).toHaveClass(/agent-focus/);
  await expect(page.locator(".talk .chip")).toHaveCount(0); // nothing here is scripted
});

test("the agent is told when a person approves and when recovery completes", async ({ page, request }) => {
  const id = await connect(page);
  const latest = () => page.evaluate(() => window.spectreVoice!.updates().at(-1));
  await call(page, "propose_rollback");
  await expect.poll(latest).toContain('phase is now "pending"');
  const proposal: string = (await (await page.request.get(`http://localhost:8100/runs/${id}`)).json()).proposal_id;
  await approve(page);
  await expect.poll(latest).toContain('phase is now "recovering"');
  await advance(request, id, 300);
  await expect.poll(latest).toContain('phase is now "recovered"');
  expect(proposal).toBeTruthy();
  expect(await page.evaluate(() => window.spectreVoice!.updates().join())).not.toContain(proposal);
});

test("new tools propose a rate limit and record a diagnosis, without naming the incident", async ({ page }) => {
  await connect(page);
  const seen = await call(page, "inspect_incident");
  expect(seen).not.toMatch(/"incident"|surge|regression/i);
  expect(JSON.parse(seen)).toMatchObject({ traffic: { rejected_pct: 0 }, database_load: { baseline_pct: expect.any(Number) } });
  expect(JSON.parse(await call(page, "record_diagnosis", { cause: "traffic_surge" }))).toEqual({ recorded: "traffic_surge" });
  expect(await call(page, "record_diagnosis", { cause: "approve" })).toContain("must be one of");
  await call(page, "propose_rate_limit");
  await expect(page.getByRole("region", { name: "Approval required" })).toContainText("Rate limit traffic");
  expect(await page.evaluate(() => Object.keys(window.spectreTools!).filter(name => /approve|cancel|execute/.test(name)))).toEqual([]);
});

test("a disconnected dashboard refuses a voice proposal", async ({ page }) => {
  let blocked = false;
  let drop!: () => Promise<void>;
  await page.routeWebSocket(/\/stream/, socket => {
    if (blocked) return void socket.close();
    drop = () => socket.close();
    socket.connectToServer();
  });
  await connect(page);
  blocked = true;
  await drop();
  await expect(connection(page)).toContainText("Reconnecting");
  expect(await call(page, "propose_rollback")).toContain("Nothing was proposed");
  await expect(page.getByTestId("status")).toHaveAttribute("data-state", "degraded critical");
});
