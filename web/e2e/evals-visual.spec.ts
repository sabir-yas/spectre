/* The evaluation workspace at the review sizes, showing fixtures only so every pixel is stable. */
import { expect, test } from "@playwright/test";
import { fixturesOnly } from "./helpers";

const SIZES = { "desktop-1920": [1920, 1080], "desktop-1440": [1440, 900], "desktop-1280": [1280, 800], mobile: [390, 844] } as const;
const VIEWS = { overview: "/evals", failure: "/evals?result=274e696cded4a783eaac7758e924f9a6" };

for (const [view, path] of Object.entries(VIEWS)) {
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    test(`evaluations ${view} at ${size}`, async ({ page }, info) => {
      test.skip(info.project.name !== "desktop", "sizes are set explicitly here");
      await page.setViewportSize({ width, height });
      await fixturesOnly(page);
      await page.goto(path);
      await expect(page.getByRole("region", { name: "Fixtures" })).toContainText("of 16 passed");
      if (view === "failure") {
        const detail = page.getByRole("article", { name: "Evaluation detail" });
        await expect(detail).toContainText("inspired by");
        await detail.getByRole("region", { name: "Assertions" }).evaluate(el => el.scrollIntoView());
      }
      await expect(page).toHaveScreenshot(`evals-${view}-${size}.png`, { maxDiffPixelRatio: 0.002 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }
}
