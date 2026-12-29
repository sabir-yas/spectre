import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = "http://127.0.0.1:8100";
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
export const rate = (page: Page) => page.getByTestId("error-rate");
export const incidentState = (page: Page) => page.getByTestId("status");
export const clock = (page: Page) => page.getByTestId("clock");
export const connection = (page: Page) => page.getByTestId("connection");
export const evidence = (page: Page) => page.getByTestId("evidence");

/** Opens an evidence tab, on whichever layout is showing. */
export const open = (page: Page, tab: "Logs" | "Deploy diff" | "Timeline") =>
  page.getByRole("tablist").isVisible().then(async visible => {
    if (!visible) await button(page, "Evidence").click();
    await page.getByRole("tab", { name: tab }).click();
  });

export async function start(page: Page): Promise<string> {
  await page.goto("/");
  const created = page.waitForResponse(r => r.url().endsWith("/runs") && r.request().method() === "POST");
  await button(page, /Start simulation/).click();
  await expect(rate(page)).toContainText("47%");
  return (await (await created).json()).id;
}

/** The test server has no clock of its own; time moves only when a test says so. */
export async function advance(request: APIRequestContext, id: string, ticks: number) {
  const response = await request.post(`${API}/runs/${id}/advance?ticks=${ticks}`);
  expect(response.ok()).toBe(true);
  return response.json();
}

/** Clicks Approve and waits until the server has accepted it, so a later `advance` moves a rollback. */
export async function approve(page: Page) {
  await button(page, "Approve rollback").click();
  await expect(incidentState(page)).toHaveAttribute("data-state", "recovering recovering");
}
