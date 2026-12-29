import { expect, test, type Page } from "@playwright/test";
import { advance, API, button, incidentState, rate } from "./helpers";

async function surge(page: Page) {
  await page.goto("/");
  await page.getByRole("combobox", { name: "Incident" }).selectOption("2");
  const created = page.waitForResponse(r => r.url().endsWith("/runs") && r.request().method() === "POST");
  await button(page, "Start simulation").click();
  const run = await (await created).json();
  await expect(incidentState(page)).toContainText("Critical");
  return run.id as string;
}

test("rolling back does not fix the surge, and a rate limit only mitigates it", async ({ page, request }) => {
  const id = await surge(page);
  await expect(page.getByText("suspected root cause")).toHaveCount(0);

  await button(page, "Propose rollback").click();
  await button(page, "Approve rollback").click();
  await expect(incidentState(page)).toHaveAttribute("data-state", "recovering recovering");
  await advance(request, id, 100);
  await expect(incidentState(page)).toHaveAttribute("data-state", "degraded critical");
  await expect(page.getByText("Rollback completed • failures persisted").first()).toBeVisible();
  await expect(button(page, "Propose rollback")).toBeDisabled();

  await button(page, "Propose rate limit").click();
  await expect(page.getByRole("region", { name: "Approval required" })).toContainText("Rate limit traffic");
  await button(page, "Approve rate limit").click();
  await expect(incidentState(page)).toHaveAttribute("data-state", "recovering recovering");
  await advance(request, id, 150);
  await expect(incidentState(page)).toHaveAttribute("data-state", "mitigated mitigated");
  await expect(rate(page)).toContainText("0%");
  const summary = page.getByRole("region", { name: "Incident summary" });
  await expect(summary).toContainText("still rejecting 40");
  await expect(summary).not.toContainText("Recovered");
});

test("the guided demo always plays incident 1", async ({ page }) => {
  await surge(page);
  await button(page, /Play guided demo/).click();
  await expect(page.getByRole("combobox", { name: "Incident" })).toHaveValue("1");
});

test("the API defaults to incident 1", async ({ request }) => {
  const run = await (await request.post(`${API}/runs`)).json();
  expect(run.incident).toBe(1);
});
