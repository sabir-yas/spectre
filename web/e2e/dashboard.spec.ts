import { expect, test } from "@playwright/test";
import { advance, button, evidence, open, start } from "./helpers";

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
  await expect(payments).toContainText("suspected root cause");
  await expect(payments).toContainText("0/4 ok");
  await expect(database).toContainText("healthy"); // the database is not the problem
  await expect(page.getByText(/↑ 503/)).toHaveCount(2);

  await button(page, "Propose rollback").click();
  await button(page, "Approve rollback").click();
  await expect(page.getByTestId("status")).toHaveAttribute("data-state", "recovering recovering");
  const seen: string[] = [];
  for (let restored = 1; restored <= 4; restored++) {
    await advance(request, id, 8); // one replica every 8 ticks
    await expect(payments).toContainText(`${restored}/4 ok`);
    seen.push(await database.innerText());
  }
  expect(seen.every(text => text.includes("healthy"))).toBe(true);
  await advance(request, id, 20);
  await expect(payments).not.toContainText("suspected root cause");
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
  await expect(evidence(page).getByRole("button", { name: /requested/ })).toContainText("manual");
  await expect(evidence(page).getByRole("button", { name: /deployed/ })).toContainText("system");
  await evidence(page).getByRole("button", { name: /deployed/ }).click();
  await expect(page.getByTestId("tip")).toContainText("09:00:00");
});
