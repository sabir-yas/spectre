/* Advisory: prints numbers and asserts only that samples were collected. */
import { expect, test, type WebSocketRoute } from "@playwright/test";
import { button, connection, rate } from "./helpers";

const percentile = (values: number[], p: number) =>
  [...values].sort((a, b) => a - b)[Math.min(values.length - 1, Math.floor(values.length * p))];
const report = (label: string, values: number[]) => console.log(
  `${label}: p50 ${percentile(values, 0.5).toFixed(0)} ms, p95 ${percentile(values, 0.95).toFixed(0)} ms, `
  + `max ${Math.max(...values).toFixed(0)} ms, n=${values.length}`);

declare global { interface Window { paints: number[] } }

test("event to paint", async ({ page }) => {
  await page.addInitScript(() => {
    window.paints = [];
    const Native = window.WebSocket;
    window.WebSocket = class extends Native {
      constructor(url: string | URL) {
        super(url);
        this.addEventListener("message", event => {
          const message = JSON.parse(event.data);
          if (message.kind !== "events") return;
          const observer = new MutationObserver(() => {
            observer.disconnect();
            requestAnimationFrame(() => setTimeout(() => window.paints.push(Date.now() - message.sent_at)));
          });
          observer.observe(document.querySelector(".app")!, { subtree: true, childList: true, characterData: true });
        });
      }
    };
  });
  await page.goto("/");
  await button(page, "Investigate INC-1").click();
  await expect(rate(page)).toContainText("47%");
  await page.waitForTimeout(40_000);
  const paints = await page.evaluate(() => window.paints);
  expect(paints.length).toBeGreaterThan(50);
  report("event to paint", paints);
});

test("reconnect after connectivity returns", async ({ page }) => {
  let blocked = false;
  let live: WebSocketRoute;
  await page.routeWebSocket(/\/stream/, socket => {
    if (blocked) return void socket.close();
    live = socket;
    socket.connectToServer();
  });
  await page.goto("/");
  await button(page, "Investigate INC-1").click();
  const times: number[] = [];
  for (let i = 0; i < 20; i++) {
    await expect(connection(page)).toContainText("Live");
    blocked = true;
    await live!.close();
    await page.waitForTimeout(3000 + (i % 10) * 200); // vary where in the backoff the network returns
    blocked = false;
    const back = Date.now();
    await expect(connection(page)).toContainText("Live");
    times.push(Date.now() - back);
  }
  report("reconnect", times);
});
