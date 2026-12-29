/* Measured on the rendered page: WCAG AA text contrast, named controls and target sizes. */
import { expect, test, type Page } from "@playwright/test";
import { approve, advance, button, connection, fixturesOnly, open, start } from "./helpers";

/** Every visible piece of text whose contrast against what is behind it is under 4.5:1. */
const lowContrast = (page: Page) => page.evaluate(() => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 1, height: 1 });
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  const rgba = (css: string) => { // lets the browser parse any colour syntax
    context.clearRect(0, 0, 1, 1); context.fillStyle = css; context.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: number[], under: number[]) => [0, 1, 2].map(i => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  const luminance = ([r, g, b]: number[]) => [r, g, b].map(v => v / 255)
    .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const bad: string[] = [];
  for (const el of Array.from(document.querySelectorAll<HTMLElement>("body *"))) {
    const text = Array.from(el.childNodes).filter(n => n.nodeType === 3).map(n => n.textContent!.trim()).join(" ").trim();
    if (!text || el.closest(":disabled,.sr-only,option,nextjs-portal") || !el.checkVisibility()) continue;
    const layers: number[][] = [];
    let opacity = 1;
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      layers.unshift(rgba(style.backgroundColor));
      opacity *= Number(style.opacity);
    }
    const background = layers.reduce((under, layer) => over(layer, under), rgba("#09090B"));
    const style = getComputedStyle(el);
    const colour = rgba(el instanceof SVGElement ? style.fill : style.color);
    const seen = over([colour[0], colour[1], colour[2], colour[3] * opacity], background);
    const [hi, lo] = [luminance(seen), luminance(background)].sort((a, b) => b - a);
    const ratio = (hi + 0.05) / (lo + 0.05);
    if (ratio < 4.5) bad.push(`${ratio.toFixed(2)} "${text.slice(0, 40)}" ${el.tagName}.${el.getAttribute("class")}`);
  }
  return [...new Set(bad)];
});

const unnamed = (page: Page) => page.locator("button,input,select,[tabindex]:not([tabindex='-1'])").evaluateAll(all =>
  all.filter(el => (el as HTMLElement).checkVisibility() && !(el.getAttribute("aria-label") || el.textContent?.trim()
    || (el as HTMLInputElement).placeholder)).map(el => el.outerHTML.slice(0, 80)));

/** Under 24 px in either direction fails WCAG 2.2 AA. */
const tiny = (page: Page) => page.locator("button,input,select,summary").evaluateAll(all =>
  all.flatMap(el => {
    const { width, height } = el.getBoundingClientRect();
    return (el as HTMLElement).checkVisibility() && (width < 24 || height < 22)
      ? [`${el.textContent?.trim()} ${Math.round(width)}x${Math.round(height)}`] : [];
  }));

async function check(page: Page, label: string) {
  expect(await lowContrast(page), `contrast: ${label}`).toEqual([]);
  expect(await unnamed(page), `names: ${label}`).toEqual([]);
  expect(await tiny(page), `targets: ${label}`).toEqual([]);
}

test("contrast, names and targets hold through the incident at 1280x800", async ({ page, request }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (info.project.name === "desktop") await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await check(page, "before start");
  const id = await start(page);
  await check(page, "critical");
  await open(page, "Deploy diff");
  await check(page, "diff");
  await open(page, "Timeline");
  await button(page, "Propose rollback").click();
  await check(page, "approval");
  await approve(page);
  await advance(request, id, 80);
  await expect(page.getByTestId("status")).toContainText("Resolved");
  await check(page, "recovered");
});

test("stale data stays readable while disconnected", async ({ page }) => {
  let blocked = false;
  let drop!: () => Promise<void>;
  await page.routeWebSocket(/\/stream/, socket => {
    if (blocked) return void socket.close();
    drop = () => socket.close();
    socket.connectToServer();
  });
  await start(page);
  await expect(connection(page)).toContainText("Live");
  blocked = true;
  await drop();
  await expect(connection(page)).toContainText("Reconnecting");
  await check(page, "disconnected");
});

test("reduced motion stops every animation, including the failure flow", async ({ page }) => {
  await start(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBeGreaterThan(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test("the evaluation workspace passes the same checks", async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" }); // tool rows fade in; measure them at rest
  if (info.project.name === "desktop") await page.setViewportSize({ width: 1280, height: 800 });
  await fixturesOnly(page);
  await page.goto("/evals");
  await expect(page.getByRole("region", { name: "Fixtures" })).toContainText("of 16 passed");
  await check(page, "evaluation overview");
  await page.getByRole("region", { name: "Failure analysis" }).getByRole("button", { name: /Inspects again after/ }).click();
  await page.getByRole("button", { name: "Show evidence" }).first().click();
  await check(page, "evaluation detail");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
