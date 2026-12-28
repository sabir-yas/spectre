import { expect, test, type Page } from "@playwright/test";
import type { Tools } from "../lib/voice";
import { advance, button, rate, start } from "./helpers";

const call = (page: Page, tool: keyof Tools) => page.evaluate(name => window.spectreTools![name](), tool);
const inspect = async (page: Page) => JSON.parse(await call(page, "inspect_incident"));

test("README walkthrough", async ({ page, request }) => {
  const id = await start(page);
  await button(page, "Deploy diff").click();
  await expect(page.locator("pre")).toContainText("DB_POOL_SIZE");
  await button(page, "Incident logs").click();
  await expect(page.locator("pre")).toContainText("PoolTimeout");
  await button(page, "Propose rollback").click();
  await button(page, "Cancel").click();
  await expect(page.getByText("Request cancelled")).toBeVisible();
  await button(page, "Propose rollback").click();
  await button(page, "Approve rollback").click();
  await expect(page.getByText("RECOVERING · RECOVERING")).toBeVisible();
  await expect(rate(page)).toContainText("47%");
  await advance(request, id, 80);
  await expect(rate(page)).toContainText("0%");
  await expect(page.getByText("checks passed")).toBeVisible();
});

test("voice tools see the latest state and cannot approve", async ({ page, request }) => {
  const id = await start(page);
  await button(page, /Talk to Spectre/).click(); // tools are captured here, as the SDK does
  await expect(button(page, /End call/)).toBeVisible();
  expect(await page.evaluate(() => Object.keys(window.spectreTools!).sort()))
    .toEqual(["inspect_incident", "propose_rollback", "show_diff", "show_logs"]);

  expect(await call(page, "show_diff")).toContain("DB_POOL_SIZE");
  await expect(page.locator("pre")).toContainText("DB_POOL_SIZE");
  expect(await call(page, "show_logs")).toContain("PoolTimeout");

  const proposed = await call(page, "propose_rollback");
  expect(JSON.parse(proposed).phase).toBe("pending");
  expect(proposed).not.toContain("proposal_id");
  await call(page, "propose_rollback"); // repeating it, or "yes", changes nothing
  expect((await inspect(page)).phase).toBe("pending");

  await button(page, "Approve rollback").click();
  await expect(page.getByText("RECOVERING · RECOVERING")).toBeVisible();
  expect(await inspect(page)).toMatchObject({ phase: "recovering", errors: 47 });
  await advance(request, id, 80);
  await expect(rate(page)).toContainText("0%");
  expect(await inspect(page)).toMatchObject({ phase: "recovered", errors: 0, version: "2.3.1" });
});

test("double clicks send one request and latency is announced", async ({ page }) => {
  let posts = 0;
  await page.route("**/propose", async route => {
    posts++;
    await new Promise(done => setTimeout(done, 800));
    await route.continue();
  });
  await start(page);
  await button(page, "Propose rollback").dblclick();
  await expect(page.getByRole("status")).toHaveText("Requesting rollback…");
  await expect(button(page, "Approve rollback")).toBeVisible();
  expect(posts).toBe(1);
});

test("a stale tab cannot approve a newer proposal", async ({ page, request }) => {
  await page.routeWebSocket(/\/stream/, () => {}); // this tab never hears about changes made elsewhere
  const id = await start(page);
  const created = page.waitForResponse("**/propose");
  await button(page, "Propose rollback").click();
  const first = await (await created).json();
  const url = `http://127.0.0.1:8100/runs/${first.id}`;
  await request.post(`${url}/cancel`, { data: { proposal_id: first.proposal_id } });
  await request.post(`${url}/propose`);

  await button(page, "Approve rollback").click();
  await expect(page.locator("[role=alert]:not(#__next-route-announcer__)")).toContainText("out of date");
  await expect(page.getByText("PENDING · CRITICAL")).toBeVisible(); // nothing was approved
  await button(page, "Approve rollback").click(); // the refreshed, current proposal
  await expect(page.getByText("RECOVERING · RECOVERING")).toBeVisible();
});

test("a lost response is reconciled with the server", async ({ page }) => {
  await start(page);
  await button(page, "Propose rollback").click();
  await page.route("**/approve", async route => { await route.fetch(); await route.abort(); });
  await button(page, "Approve rollback").click();
  await expect(page.getByText("RECOVERING · RECOVERING")).toBeVisible();
});

test("an API restart is explained and recoverable", async ({ page }) => {
  await start(page);
  // A restarted API has an empty store, so every known run returns 404.
  await page.route("**/runs/**", route => route.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" } }));
  await button(page, "Propose rollback").click();
  await expect(page.getByText("API restarted")).toBeVisible();
  await page.unroute("**/runs/**");
  await button(page, /Start simulation/).click();
  await expect(rate(page)).toContainText("47%");
});

test("an unreachable API is reported without losing the run", async ({ page }) => {
  await start(page);
  await page.route("**/runs/**", route => route.abort());
  await button(page, "Propose rollback").click();
  await expect(page.getByText("Check that the API is running")).toBeVisible();
  await expect(rate(page)).toContainText("47%");
});

test("keyboard only", async ({ page, request }) => {
  await page.goto("/");
  const created = page.waitForResponse(r => r.url().endsWith("/runs"));
  const press = async (name: string | RegExp) => {
    const target = button(page, name);
    for (let i = 0; i < 20 && !(await target.evaluate(el => el === document.activeElement)); i++)
      await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    await page.keyboard.press("Enter");
  };
  const incident = page.getByRole("article", { name: "Incident" });
  await press(/Start simulation/);
  await expect(rate(page)).toContainText("47%");
  await press("Deploy diff");
  await press("Propose rollback");
  await expect(incident).toBeFocused(); // never stranded on <body>, never auto-focused on Approve
  await press("Approve rollback");
  await expect(incident).toBeFocused();
  await advance(request, (await (await created).json()).id, 80);
  await expect(rate(page)).toContainText("0%");
});

test("no horizontal overflow on a narrow screen", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await start(page);
  await button(page, "Propose rollback").click();
  await expect(button(page, "Approve rollback")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
