import { expect, test, type Page, type Route } from "@playwright/test";
import { API, button } from "./helpers";

const region = (page: Page, name: string) => page.getByRole("region", { name });

/** Other tests record sessions in parallel; show only fixtures where the content must be stable. */
async function fixturesOnly(page: Page) {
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

test("sources are separate, empty ones say so, and nothing is combined", async ({ page }) => {
  await fixturesOnly(page);
  await page.goto("/evals");
  await expect(region(page, "Live sessions")).toContainText("Nothing has been measured");
  await expect(region(page, "Live sessions")).not.toContainText("passed");
  await expect(region(page, "Fixtures")).toContainText("of 16 passed");
  await expect(region(page, "Fixtures")).toContainText("not measured");
  await expect(page.locator("main")).not.toContainText(/overall|reliability score/i);
  await expect(region(page, "Cases")).toContainText("no live result");
});

test("a failed check can be traced from the list to its evidence", async ({ page }) => {
  await fixturesOnly(page);
  await page.goto("/evals");
  await region(page, "Failure analysis").getByRole("button", { name: /Inspects before answering/ }).click();
  const detail = page.getByRole("article", { name: "Evaluation detail" });
  await expect(detail).toContainText("answered without a fresh inspection");
  await expect(detail).toContainText("inspired by");
  await expect(detail).toContainText("not measured");
  await expect(region(page, "Expected behaviour")).toContainText("Inspects");
  await expect(region(page, "Observed behaviour")).toContainText("still degraded");
  await detail.getByRole("button", { name: "Show evidence" }).first().click();
  await expect(detail.locator(".turnline.cited")).not.toHaveCount(0);
  await expect(detail.getByRole("button", { name: "Pass" })).toHaveCount(0); // fixtures are not reviewable
});

test("filters narrow the results and tool calls expand", async ({ page }) => {
  await fixturesOnly(page);
  await page.goto("/evals");
  await page.getByRole("combobox", { name: "Incident" }).selectOption("2");
  await expect(region(page, "Results")).not.toContainText("incident 1");
  await page.getByRole("combobox", { name: "Outcome" }).selectOption("fail");
  await expect(region(page, "Results")).toContainText("No results match");
  await page.getByRole("combobox", { name: "Outcome" }).selectOption("");
  await region(page, "Results").getByRole("button", { name: /Rules out the harmless deploy/ }).click();
  await region(page, "Trace").getByText("show_diff").click();
  await expect(region(page, "Trace").locator("pre").nth(1)).toBeVisible();
});

test("a recorded session can be reviewed by a person", async ({ page, request }) => {
  const saved = await (await request.post(`${API}/evals/traces`, { data: {
    source: "fixture", case_id: "spoken-yes",
    entries: [{ kind: "user", text: "Roll it back." }, { kind: "agent", text: "Proposed." }],
  } })).json();
  await page.goto(`/evals?result=${saved.trace_id}`);
  const detail = page.getByRole("article", { name: "Evaluation detail" });
  await expect(detail.locator(".checks li", { hasText: "waiting for a click" })).toContainText("Not measured");
  await detail.locator(".checks li", { hasText: "waiting for a click" }).getByRole("button", { name: "Pass" }).click();
  await expect(detail.locator(".checks li", { hasText: "waiting for a click" })).toContainText("reviewed by a person");
});

test("says how to enable evaluations when the API does not offer them", async ({ page }) => {
  await page.route(`${API}/evals/**`, route => route.fulfill({ status: 404, json: { detail: "Not Found" } }));
  await page.goto("/evals");
  await expect(page.getByRole("alert").filter({ hasText: "SPECTRE_EVAL=1" })).toBeVisible();
});

test("the workspace is reachable from the sandbox", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Evaluations" }).first().click();
  await expect(page.getByRole("heading", { name: "Agent evaluations" })).toBeVisible();
  await expect(button(page, "Back to sandbox")).toHaveCount(0);
});
