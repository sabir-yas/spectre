import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const API = "http://127.0.0.1:8100";
export const button = (page: Page, name: string | RegExp) => page.getByRole("button", { name });
export const rate = (page: Page) => page.getByRole("heading", { level: 2 });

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
