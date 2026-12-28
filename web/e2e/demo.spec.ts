import { expect, test, type Page } from "@playwright/test";
import { advance, button, evidence, open } from "./helpers";

const talk = (page: Page) => page.getByRole("list", { name: "Conversation", includeHidden: true });
const stage = (page: Page) => page.getByTestId("stage");

async function playToApproval(page: Page) {
  await page.goto("/");
  const created = page.waitForResponse(r => r.url().endsWith("/runs") && r.request().method() === "POST");
  await button(page, "Watch the guided demo").click();
  const id: string = (await (await created).json()).id;
  await expect(stage(page)).toHaveAttribute("data-state", "scripted-waiting", { timeout: 20_000 });
  return id;
}

test("the demo runs without a microphone, is labelled, and stops at approval", async ({ page, request }) => {
  const approvals: string[] = [];
  page.on("request", r => { if (/\/(approve|cancel)$/.test(r.url())) approvals.push(r.url()); });
  const id = await playToApproval(page);

  await expect(page.getByTestId("voice-mode")).toHaveText("Scripted");
  await expect(talk(page)).toContainText("Payments is failing 47% of charges");
  for (const tool of ["inspect_incident", "show_logs", "show_diff", "propose_rollback"])
    await expect(talk(page).locator(".tool", { hasText: tool })).toHaveCount(1);
  await expect(talk(page).locator(".msg .chip")).toHaveCount(await talk(page).locator(".msg").count());

  await advance(request, id, 30);
  await page.waitForTimeout(1500); // given every chance, it still does not approve
  await expect(page.getByTestId("status")).toHaveAttribute("data-state", "pending critical");
  expect(approvals).toEqual([]);

  await button(page, "Approve rollback").click();
  await expect(talk(page)).toContainText("Rollback approved by click");
  await advance(request, id, 24);
  await expect(talk(page)).toContainText("I wouldn't call it recovered yet");
  await expect(talk(page)).not.toContainText("Recovered. Errors");
  await advance(request, id, 60);
  await expect(talk(page)).toContainText("Recovered. Errors are at 0% and payments is back on v2.3.1.");
  await expect(stage(page)).toHaveAttribute("data-state", "scripted-done");
  await open(page, "Timeline");
  await expect(evidence(page).getByRole("button", { name: /requested/ })).toContainText("scripted");
  await expect(evidence(page).getByRole("button", { name: /approved/ })).toContainText("manual");
  expect(approvals).toHaveLength(1);
});

test("cancelling ends the demo without changes", async ({ page }) => {
  await playToApproval(page);
  await button(page, "Cancel").click();
  await expect(talk(page)).toContainText("Cancelled. Nothing was changed.");
  await expect(stage(page)).toHaveAttribute("data-state", "scripted-done");
});

test("the demo can be stopped, and live voice takes over from it", async ({ page }) => {
  await playToApproval(page);
  await button(page, "Stop demo").click();
  await expect(page.getByTestId("voice-mode")).toHaveText("Offline");
  await button(page, "Play guided demo").click(); // the proposal is still pending: it picks up from there
  await expect(stage(page)).toHaveAttribute("data-state", "scripted-waiting", { timeout: 20_000 });
  await expect(talk(page).locator(".tool", { hasText: "propose_rollback" })).toHaveCount(0);
  await button(page, "Start voice session").click();
  await expect(stage(page)).toHaveAttribute("data-state", "listening");
  await expect(page.getByTestId("voice-mode")).toHaveText("Live voice");
});

test("the demo still works when voice is unavailable", async ({ page }) => {
  await page.goto("/");
  await button(page, /Start simulation/).click();
  await button(page, "Start voice session").click();
  await expect(stage(page)).toHaveAttribute("data-state", "listening");
  await page.evaluate(() => window.spectreVoice!.fail());
  await expect(stage(page)).toContainText("Voice unavailable");
  await button(page, "Play guided demo").click();
  await expect(stage(page)).toHaveAttribute("data-state", "scripted-waiting", { timeout: 20_000 });
  await expect(button(page, "Approve rollback")).toBeEnabled(); // manual mode too
});
