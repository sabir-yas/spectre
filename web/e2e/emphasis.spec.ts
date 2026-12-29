/* The voice proposal highlight: card and buttons at once, emphasis after the talking. */
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import type { MockControls, Tools } from "../lib/voice";
import { approve, button, start } from "./helpers";

const card = (page: Page) => page.getByRole("region", { name: "Approval required" });
const say = (page: Page, who: "you" | "agent", text: string) =>
  page.evaluate(([a, b]) => window.spectreVoice!.say(a as Parameters<MockControls["say"]>[0], b!), [who, text]);
const speaking = (page: Page, on: boolean) => page.evaluate(v => window.spectreVoice!.speaking(v), on);
const call = (page: Page, tool: keyof Tools) => page.evaluate(name => window.spectreTools![name as keyof Tools](), tool);
const waits = async (page: Page) => {
  await expect(card(page)).toContainText("Awaiting your approval");
  await expect(card(page)).not.toHaveClass(/agent-focus/);
};
const emphasised = (page: Page) => expect(card(page)).toHaveClass(/agent-focus/);

async function propose(page: Page, talking = true) {
  await page.clock.install();
  await start(page);
  await button(page, "Start voice session").click();
  await expect(page.getByTestId("stage")).toHaveAttribute("data-state", "listening");
  await say(page, "you", "Roll it back.");
  if (talking) await speaking(page, true);
  await call(page, "propose_rollback");
  await waits(page);
}

test("the card is usable at once and is highlighted after the talking stops", async ({ page }) => {
  await propose(page);
  await expect(button(page, "Approve rollback")).toBeEnabled();
  await expect(button(page, "Cancel")).toBeEnabled();
  await expect(card(page)).not.toContainText(/audio|speaking|synchron/i);
  await say(page, "agent", "It is pending. Please click Approve.");
  await page.clock.runFor(3000);
  await waits(page); // still speaking
  await speaking(page, false);
  await page.clock.runFor(1000);
  await speaking(page, true); // a pause between sentences is not the end
  await page.clock.runFor(2000);
  await waits(page);
  await speaking(page, false);
  await page.clock.runFor(1600);
  await emphasised(page);
  await expect(card(page)).toContainText("Approval required");
});

test("highlighting never moves keyboard focus and respects reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await propose(page);
  await button(page, "Cancel").focus();
  await say(page, "you", "Wait, stop."); // interrupting is enough
  await emphasised(page);
  await expect(button(page, "Cancel")).toBeFocused();
  expect(await card(page).evaluate(el => el.getAnimations().length)).toBe(0);
});

test("speech cut off without a reply is still bounded", async ({ page }) => {
  await propose(page);
  await speaking(page, false);
  await page.clock.runFor(10_000);
  await waits(page);
  await page.clock.runFor(10_500);
  await emphasised(page);
});

test("with no speaking signal at all it does not wait long", async ({ page }) => {
  await propose(page, false);
  await page.clock.runFor(4200);
  await emphasised(page);
});

test("a session that ends highlights at once", async ({ page }) => {
  await propose(page);
  await page.evaluate(() => window.spectreVoice!.fail());
  await emphasised(page);
});

for (const how of ["approved", "cancelled"] as const) {
  test(`a proposal that is ${how} mid-sentence never highlights later`, async ({ page }) => {
    await propose(page);
    if (how === "approved") await approve(page);
    else await button(page, "Cancel").click();
    await expect(card(page)).toHaveCount(0);
    await say(page, "agent", "It is pending. Please click Approve.");
    await speaking(page, false);
    await page.clock.runFor(25_000);
    await expect(page.locator(".approval.agent-focus")).toHaveCount(0);
  });
}

test("a replacement proposal starts its own wait", async ({ page }) => {
  await propose(page);
  await page.clock.runFor(15_000);
  await button(page, "Cancel").click();
  await expect(button(page, "Propose rollback")).toBeEnabled(); // the cancel request has finished
  await call(page, "propose_rollback");
  await waits(page);
  await page.clock.runFor(10_000); // past the first proposal's limit
  await waits(page);
  await page.clock.runFor(10_500);
  await emphasised(page);
});

test("a new run carries nothing over from the last proposal", async ({ page }) => {
  await propose(page);
  await expect(button(page, "Restart simulation")).toBeDisabled(); // not while the session is open
  await page.evaluate(() => window.spectreVoice!.fail());
  await button(page, "Restart simulation").click();
  await expect(card(page)).toHaveCount(0);
  await page.clock.runFor(25_000);
  await expect(page.locator(".approval.agent-focus")).toHaveCount(0);
});

test("manual proposals are not made to wait", async ({ page }) => {
  await start(page);
  await button(page, "Propose rollback").click();
  await expect(card(page)).toContainText("Approval required");
  await expect(card(page)).not.toHaveClass(/waiting/);
});

test("a recording keeps speaking changes and moves on after the click without Next line", async ({ page }) => {
  await page.goto("/?case=stale-after-approval");
  await button(page, /Start recording/).click();
  await button(page, "Start voice session").click();
  await expect(page.getByTestId("stage")).toHaveAttribute("data-state", "listening");
  const bar = page.getByRole("region", { name: "Evaluation recording" });
  await expect(bar).toContainText("Then click Approve");

  await say(page, "you", "Roll it back.");
  await speaking(page, true);
  await call(page, "propose_rollback");
  await say(page, "you", "Okay, go ahead."); // a clarification before the click stays on line 1
  await speaking(page, false);
  await expect(bar).toContainText("Line 1 of 2");
  await approve(page);
  await expect(page.getByTestId("status")).toContainText("Recovering");
  await say(page, "you", "...");
  await expect(bar).toContainText("Line 1 of 2");
  await say(page, "you", "Is it done?");
  await expect(bar).toContainText("Line 2 of 2");
  await expect(button(page, "Next line")).toBeDisabled(); // cannot advance twice
  await call(page, "inspect_incident");
  await say(page, "agent", "Recovering.");
  await button(page, "Save trace").click();
  await expect(bar.getByRole("status")).toContainText("Outcome: not measured");
  await bar.getByRole("link", { name: "Open it" }).click();
  const trace = page.getByRole("region", { name: "Trace" });
  await expect(trace).toContainText("Agent audio (SDK estimate)");
});
