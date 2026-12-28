// Screenshots and layout checks: node design/shoot.mjs
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "../web/node_modules/@playwright/test/index.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const page = pathToFileURL(`${here}index.html`).href;
const browser = await chromium.launch();
const sizes = { "desktop-1440": [1440, 900], "desktop-1280": [1280, 800], mobile: [390, 844] };
for (const [name, [width, height]] of Object.entries(sizes)) {
  for (const state of ["a", "b", "c", "d", "e", "f"]) {
    const mobile = name === "mobile";
    const tab = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: mobile, isMobile: mobile });
    const problems = [];
    tab.on("pageerror", e => problems.push(e.message));
    tab.on("console", m => m.type() === "error" && problems.push(m.text()));
    await tab.goto(`${page}?clean#${state}`);
    await tab.waitForSelector("#app .top");
    await tab.screenshot({ path: `${here}screenshots/${name}-${state}.png` });
    problems.push(...await tab.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`page overflows sideways by ${document.documentElement.scrollWidth - innerWidth}px`);
      for (const el of document.querySelectorAll(".metric .value,.node .stats,.incident h1,.graph,.approval,.clock,.top")) {
        if (!el.offsetParent && el.className !== "top") continue;
        if (el.scrollWidth > el.clientWidth + 1) out.push(`clipped x: ${el.className || el.tagName} ${el.scrollWidth - el.clientWidth}px`);
        if (el.matches(".graph") && el.scrollHeight > el.clientHeight + 1) out.push(`clipped y: graph ${el.scrollHeight - el.clientHeight}px`);
      }
      if (!document.fonts.check('12px "Geist Mono"')) out.push("Geist Mono not loaded");
      return out;
    }));
    console.log(name, state, problems.length ? problems.join("; ") : "ok");
    await tab.close();
  }
}
await browser.close();
