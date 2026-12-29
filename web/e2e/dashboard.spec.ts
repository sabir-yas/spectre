import { expect, test, type WebSocketRoute } from "@playwright/test";
import { approve, advance, button, clock, evidence, open, rate, start, timeline } from "./helpers";

test("the chart cursor reads real samples, by keyboard too", async ({ page }) => {
  await start(page);
  const chart = page.getByRole("img", { name: /Error rate, p95 latency/ });
  await chart.focus();
  await expect(page.getByTestId("tip")).toContainText("09:04:58");
  await expect(page.getByTestId("tip")).toContainText("payments 46.9%");
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowLeft"); // 200 ticks back, before the deploy
  await expect(page.getByTestId("tip")).toContainText("08:58:18");
  await expect(page.getByTestId("tip")).toContainText("payments 0%");
  await expect(page.getByTestId("tip")).toContainText("/40");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("tip")).toHaveCount(0);
});

test("the graph shows failure spreading upward and recovery replica by replica", async ({ page, request }) => {
  const id = await start(page);
  const payments = page.getByTestId("node-payments"), database = page.getByTestId("node-database");
  await expect(payments).toContainText("0/4 ok");
  await expect(database).toContainText("healthy"); // the database is not the problem
  await expect(page.getByText("← 503")).toHaveCount(2);

  await button(page, "Propose rollback").click();
  await approve(page);
  const seen: string[] = [];
  for (let restored = 1; restored <= 4; restored++) {
    await advance(request, id, 8); // one replica every 8 ticks
    await expect(payments).toContainText(`${restored}/4 ok`);
    seen.push(await database.innerText());
  }
  expect(seen.every(text => text.includes("healthy"))).toBe(true);
  await advance(request, id, 20);
});

test("selecting a service filters the logs to it", async ({ page }) => {
  await start(page);
  await page.getByTestId("node-checkout").click();
  await open(page, "Logs");
  await expect(evidence(page)).toContainText("POST /charge");
  await expect(evidence(page)).not.toContainText("PoolTimeout");
});

test("logs can be searched and filtered", async ({ page }) => {
  await start(page);
  await open(page, "Logs");
  await page.getByRole("searchbox", { name: "Search logs" }).fill("pooltimeout");
  await expect(evidence(page).locator("mark").first()).toHaveText("PoolTimeout");
  await expect(evidence(page)).not.toContainText("POST /charge");
  await page.getByRole("searchbox", { name: "Search logs" }).fill("no such line (");
  await expect(evidence(page)).toContainText("No log lines match");
  await page.getByRole("searchbox", { name: "Search logs" }).fill("");
  await page.getByRole("combobox", { name: "Service" }).selectOption("payments");
  await button(page, "Errors only").click();
  await expect(evidence(page)).not.toContainText("rollout");
});

test("the timeline records who acted and moves the chart cursor", async ({ page }) => {
  await start(page);
  await button(page, "Propose rollback").click();
  await button(page, "Approve rollback").click();
  await open(page, "Timeline");
  await expect(timeline(page).getByRole("button", { name: /requested/ })).toContainText("manual");
  await expect(timeline(page).getByRole("button", { name: /deployed/ })).toContainText("system");
  await timeline(page).getByRole("button", { name: /deployed/ }).click();
  await expect(page.getByTestId("tip")).toContainText("09:00:00");
});

test("recovery ends with a measured before and after, and can be run again", async ({ page, request }) => {
  const id = await start(page);
  await button(page, "Propose rollback").click();
  await expect(page.getByRole("region", { name: "Approval required" })).toContainText("v2.3.2 → v2.3.1");
  await approve(page);
  const progress = page.getByRole("progressbar", { name: "Replicas restored" });
  await expect(progress).toHaveAttribute("aria-valuenow", "0");
  await advance(request, id, 16);
  await expect(progress).toHaveAttribute("aria-valuenow", "2");
  await advance(request, id, 400); // the pre-incident samples have rolled off by now
  const summary = page.getByRole("region", { name: "Incident summary" });
  await expect(summary).toContainText(/Charge error rate0%47%0%/);
  await expect(summary).toContainText(/DB pool size40440/);
  await button(page, "Run again").click();
  await expect(rate(page)).toContainText("47%");
  await expect(summary).toHaveCount(0);
});

test("a disconnected dashboard says so and blocks remediation until state is restored", async ({ page, request }) => {
  let blocked = false;
  let live: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/stream/, socket => {
    if (blocked) return void socket.close();
    live = socket;
    socket.connectToServer();
  });
  let commands = 0;
  page.on("request", r => { if (/\/(approve|cancel)$/.test(r.url())) commands++; });
  const id = await start(page);
  await button(page, "Propose rollback").click();
  await expect(button(page, "Approve rollback")).toBeEnabled();
  blocked = true;
  await live!.close();
  await expect(page.getByTestId("stale")).toContainText("Disconnected");
  await expect(button(page, "Approve rollback")).toBeDisabled();
  await expect(button(page, "Cancel")).toBeDisabled();
  await advance(request, id, 5); // the server moves on without this tab
  blocked = false;
  await expect(page.getByTestId("stale")).toHaveCount(0);
  await expect(clock(page)).toContainText("09:05:08");
  await expect(button(page, "Approve rollback")).toBeEnabled();
  expect(commands).toBe(0);
});

test("the incident list can be revisited without losing the run", async ({ page }) => {
  await start(page);
  await button(page, "Incidents").click();
  await expect(page.getByRole("heading", { name: "Incident response" })).toBeVisible();
  await expect(page.getByTestId("status")).toHaveCount(0); // no incident controls here
  await page.getByRole("button", { name: "INC-1", exact: true }).click();
  await expect(page.getByTestId("error-rate")).toContainText("47%");
});

test("the sidebar collapses, stays named and remembers the choice", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop", "phones use a bottom bar");
  await page.setViewportSize({ width: 1440, height: 900 }); // narrower windows start collapsed
  await page.goto("/");
  const width = () => page.locator(".side").evaluate(el => el.getBoundingClientRect().width);
  await button(page, "Collapse").click();
  await expect.poll(width).toBe(64);
  await expect(page.getByRole("link", { name: "Evaluations", exact: true })).toBeVisible();
  await page.reload();
  await expect.poll(width).toBe(64);
  await button(page, "Expand").click();
  await expect.poll(width).toBe(216);
});
