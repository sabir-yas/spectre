import { expect, type APIRequestContext, type Page, type Route } from "@playwright/test";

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

/** Other tests record sessions in parallel; show only fixtures where the content must be stable. */
export async function fixturesOnly(page: Page) {
  await page.route(`${API}/evals/results`, async (route: Route) => {
    const body = await (await route.fetch()).json();
    body.results = body.results.filter((r: { note: string }) => r.note);
    body.summary = body.summary.map((s: { source: string }) => {
      const mine = body.results.filter((r: { source: string }) => r.source === s.source);
      const count = (outcome: string) => mine.filter((r: { outcome: string }) => r.outcome === outcome).length;
      return { source: s.source, total: mine.length, passed: count("pass"), failed: count("fail"),
        inconclusive: count("inconclusive"), not_measured: count("not_measured"), reviewed: 0 };
    });
    await route.fulfill({ json: body });
  });
}
