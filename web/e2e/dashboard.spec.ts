import { expect, test } from "@playwright/test";
import { start } from "./helpers";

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
