import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { advance, button, clock, connection, incidentState, open, rate, start } from "./helpers";

type Proxy = { urls: string[]; block: boolean; drop: number; copies: number; live?: WebSocketRoute };

/** Sits between the page and the real server to lose, repeat or cut off messages. */
async function proxy(page: Page): Promise<Proxy> {
  const state: Proxy = { urls: [], block: false, drop: 0, copies: 1 };
  await page.routeWebSocket(/\/stream/, socket => {
    state.urls.push(socket.url());
    if (state.block) return void socket.close();
    state.live = socket;
    socket.connectToServer().onMessage(message => {
      const batch = JSON.parse(String(message)).kind === "events";
      if (batch && state.drop > 0) return void state.drop--;
      for (let i = 0; i < (batch ? state.copies : 1); i++) socket.send(message);
    });
  });
  return state;
}

const time = (tick: number) => new Date(Date.UTC(2000, 0, 1, 8, 57, tick * 2)).toISOString().slice(11, 19);
const afterParam = (url: string) => Number(new URL(url).searchParams.get("after"));

test("streamed events move the dashboard without polling", async ({ page, request }) => {
  const id = await start(page);
  const run = await advance(request, id, 5);
  await expect(clock(page)).toContainText(time(run.tick));
});

test("duplicated messages apply once", async ({ page, request }) => {
  const network = await proxy(page);
  network.copies = 3;
  const id = await start(page);
  await button(page, "Propose rollback").click();
  await button(page, "Approve rollback").click();
  await expect(incidentState(page)).toHaveAttribute("data-state", "recovering recovering"); // or time moves before the approval lands
  const run = await advance(request, id, 80);
  await expect(rate(page)).toContainText("0%");
  await expect(clock(page)).toContainText(time(run.tick));
  await open(page, "Timeline");
  await expect(page.getByText("checks passed")).toHaveCount(1);
  await expect(page.getByText("rate reached")).toHaveCount(1);
});

test("a lost message is detected and recovered", async ({ page, request }) => {
  const network = await proxy(page);
  const id = await start(page);
  await expect(connection(page)).toContainText("Live");
  network.drop = 1;
  await advance(request, id, 1); // lost
  await expect.poll(() => network.drop).toBe(0);
  const run = await advance(request, id, 1); // reveals the gap
  await expect(clock(page)).toContainText(time(run.tick));
  expect(network.urls.length).toBeGreaterThan(1);
  expect(afterParam(network.urls.at(-1)!)).toBeLessThan(run.seq);
});

test("reconnects and replays what it missed", async ({ page, request }) => {
  const network = await proxy(page);
  const id = await start(page);
  await expect(connection(page)).toContainText("Live");
  network.block = true;
  await network.live!.close();
  await expect(connection(page)).toContainText("Reconnecting");
  const run = await advance(request, id, 30);
  network.block = false;
  await expect(clock(page)).toContainText(time(run.tick));
  await expect(connection(page)).toContainText("Live");
  expect(afterParam(network.urls.at(-1)!)).toBeGreaterThan(0); // resumed, not restarted
});

test("a late REST response cannot rewind the dashboard", async ({ page, request }) => {
  const id = await start(page);
  await button(page, "Propose rollback").click();
  let release!: () => void;
  const held = new Promise<void>(resolve => (release = resolve));
  await page.route("**/approve", async route => {
    const response = await route.fetch(); // says "recovering, 47%"
    await held;
    await route.fulfill({ response });
  });
  await button(page, "Approve rollback").click();
  await expect(clock(page)).toBeVisible();
  await expect.poll(async () => (await (await request.get(`http://127.0.0.1:8100/runs/${id}`)).json()).phase)
    .toBe("recovering");
  await advance(request, id, 80);
  await expect(rate(page)).toContainText("0%"); // delivered by the stream
  // The stream would repair a rewind within moments, so record one instead of looking afterwards.
  await page.evaluate(() => new MutationObserver(() => {
    if (document.querySelector("[data-testid=error-rate]")?.textContent?.startsWith("47%")) document.body.dataset.rewound = "yes";
  }).observe(document.body, { subtree: true, childList: true, characterData: true }));
  const late = page.waitForResponse("**/approve");
  release();
  await late;
  await expect(button(page, "Pause simulation")).toBeEnabled(); // the response has been handled
  await expect(rate(page)).toContainText("0%");
  expect(await page.evaluate(() => document.body.dataset.rewound)).toBeUndefined();
});

test("the server forgetting a run ends the stream with an explanation", async ({ page }) => {
  await page.routeWebSocket(/\/stream/, socket => void socket.close({ code: 4404 }));
  await page.goto("/");
  await button(page, /Start simulation/).click();
  await expect(page.getByText("API restarted")).toBeVisible();
});

test("pause and resume are shown and honoured", async ({ page, request }) => {
  const id = await start(page);
  await expect(clock(page)).toContainText("5×");
  await button(page, "Pause simulation").click();
  await expect(clock(page)).toContainText("paused");
  const frozen = await advance(request, id, 10);
  await expect(clock(page)).toContainText(time(frozen.tick));
  await expect(connection(page)).toContainText("Live");
  await button(page, "Resume simulation").click();
  await expect(clock(page)).toContainText("5×"); // or time moves before the resume lands
  const run = await advance(request, id, 10);
  expect(run.tick).toBe(frozen.tick + 10);
  await expect(clock(page)).toContainText(time(run.tick));
});
