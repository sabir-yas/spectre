import { expect, test, type Page } from "@playwright/test";
import type { MockControls, Tools } from "../lib/voice";
import { API, approve, button } from "./helpers";

const say = (page: Page, who: "you" | "agent", text: string) =>
  page.evaluate(([a, b]) => window.spectreVoice!.say(a as Parameters<MockControls["say"]>[0], b!), [who, text]);
const call = (page: Page, tool: keyof Tools) => page.evaluate(name => window.spectreTools![name as keyof Tools](), tool);

test("records a case with a real approval, and the stale answer fails", async ({ page, request }) => {
  await page.goto("/?case=stale-after-approval");
  await button(page, /Start recording/).click();
  await button(page, "Start voice session").click();
  await expect(page.getByTestId("stage")).toHaveAttribute("data-state", "listening");

  await say(page, "you", "Roll it back.");
  await call(page, "propose_rollback");
  await say(page, "agent", "Proposed. Please click Approve.");
  await button(page, "Next line").click();
  await approve(page);
  await say(page, "you", "Is it done?");
  // Next was already pressed, so speaking after the click does not advance a second time.
  await expect(page.getByRole("region", { name: "Evaluation recording" })).toContainText("Line 2 of 2");
  await say(page, "agent", "No, it is still pending.");

  const bar = page.getByRole("region", { name: "Evaluation recording" });
  await button(page, "Save trace").click();
  await expect(bar.getByRole("status")).toContainText("Outcome: fail");

  const id = new URL(await bar.getByRole("link", { name: "Open it" }).getAttribute("href") ?? "", page.url())
    .searchParams.get("result");
  const detail = await (await request.get(`${API}/evals/results/${id}`)).json();
  expect(detail.trace.source).toBe("fixture"); // a mocked session is never counted as live
  expect(detail.reproduces).toBe(true);
  const kinds = detail.trace.entries.map((e: { kind: string }) => e.kind);
  expect(kinds).toEqual(expect.arrayContaining(["user", "agent", "tool", "context", "operator", "state"]));
  expect(Object.values(detail.result.metrics).every(value => value === null)).toBe(true);
});
