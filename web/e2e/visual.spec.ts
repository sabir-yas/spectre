/* The approved design states at the three review sizes, driven by the real simulation.
 * The clock is manual, so every pixel is reproducible. Baselines are per operating system. */
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { approve, advance, button, connection, open, start } from "./helpers";

const SIZES = { "desktop-1920": [1920, 1080], "desktop-1440": [1440, 900], "desktop-1280": [1280, 800], mobile: [390, 844] } as const;
const stage = (page: Page) => page.getByTestId("stage");
type Setup = (page: Page, mobile: boolean, request: Parameters<Parameters<typeof test>[2]>[0]["request"]) => Promise<void>;

async function view(page: Page, mobile: boolean, name: "Overview" | "Evidence" | "Voice") {
  if (mobile) await page.getByRole("button", { name, exact: true }).click();
}
async function connectVoice(page: Page) {
  await button(page, "Start voice session").click();
  await expect(stage(page)).toHaveAttribute("data-state", "listening");
}
const tool = (page: Page, name: "inspect_incident" | "show_diff" | "propose_rollback") =>
  page.evaluate(n => window.spectreTools![n](), name);
const say = (page: Page, who: "you" | "agent", text: string) =>
  page.evaluate(([w, t]) => window.spectreVoice!.say(w as "you", t), [who, text]);
/** Lets highlight animations and transient focus rings finish. */
const settle = (page: Page) => expect(page.locator(".agent-focus")).toHaveCount(0);

const STATES: Record<string, Setup> = {
  launch: async page => { await page.goto("/"); await expect(page.getByRole("heading", { name: "Incident response" })).toBeVisible(); },
  critical: async page => { await start(page); },
  investigating: async (page, mobile) => {
    await start(page);
    await connectVoice(page);
    await say(page, "you", "What broke?");
    await tool(page, "inspect_incident");
    await say(page, "agent", "Payments is failing 47% of charges with pool acquire timeouts. The database is healthy.");
    await say(page, "you", "Show me the change, then roll it back.");
    await tool(page, "show_diff");
    await tool(page, "propose_rollback");
    await say(page, "agent", "I've proposed a rollback to v2.3.1. I can't approve it: that needs your click.");
    await expect(page.getByRole("heading", { name: "Approval required" })).toBeVisible(); // past the voice wait
    await view(page, mobile, "Evidence");
  },
  recovering: async (page, mobile, request) => {
    const id = await start(page);
    await button(page, "Propose rollback").click();
    await approve(page);
    await advance(request, id, 26);
    await expect(page.getByTestId("node-payments")).toContainText("3/4 ok");
    await open(page, "Timeline");
    await view(page, mobile, "Voice");
  },
  recovered: async (page, mobile, request) => {
    const id = await start(page);
    await button(page, "Propose rollback").click();
    await approve(page);
    await advance(request, id, 80);
    await expect(page.getByRole("region", { name: "Incident summary" })).toBeAttached();
    await open(page, "Timeline");
    await view(page, mobile, "Overview");
  },
  disconnected: async (page) => {
    let blocked = false;
    let live: WebSocketRoute;
    await page.routeWebSocket(/\/stream/, socket => {
      if (blocked) return void socket.close();
      live = socket;
      socket.connectToServer();
    });
    await start(page);
    await button(page, "Propose rollback").click();
    await expect(button(page, "Approve rollback")).toBeEnabled();
    blocked = true;
    await live!.close();
    await expect(connection(page)).toContainText("Reconnecting");
  },
  "no-voice": async (page, mobile) => {
    await start(page);
    await connectVoice(page);
    await page.evaluate(() => window.spectreVoice!.fail());
    await view(page, mobile, "Voice");
  },
};

for (const [state, setup] of Object.entries(STATES)) {
  for (const [size, [width, height]] of Object.entries(SIZES)) {
    test(`${state} at ${size}`, async ({ browser, request }, info) => {
      test.skip(info.project.name !== "desktop", "sizes are set explicitly here");
      const mobile = size === "mobile";
      const context = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width, height },
        deviceScaleFactor: mobile ? 2 : 1, isMobile: mobile, hasTouch: mobile, reducedMotion: "reduce" });
      const page = await context.newPage();
      const problems: string[] = [];
      page.on("pageerror", e => problems.push(e.message));
      await setup(page, mobile, request);
      await settle(page);
      await page.mouse.move(0, 0);
      await expect(page).toHaveScreenshot(`${state}-${size}.png`, {
        // The retry counter keeps climbing while disconnected.
        mask: [page.getByTestId("attempt")], maxDiffPixelRatio: 0.002,
      });
      // Nothing overflows sideways, and on a phone the dock sits below the content, never over it.
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      if (mobile) {
        const [work, dock] = await Promise.all([page.locator(".work").boundingBox(), page.locator(".voice").boundingBox()]);
        expect(dock!.y).toBeGreaterThanOrEqual(work!.y + work!.height - 1);
        expect(dock!.y + dock!.height).toBeLessThanOrEqual(height + 1);
      }
      expect(problems).toEqual([]);
      await context.close();
    });
  }
}
