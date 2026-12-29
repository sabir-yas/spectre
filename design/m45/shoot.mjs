/* Screenshots of both directions at the four review sizes, plus layout and contrast checks.
 * node design/m45/shoot.mjs   (uses the Playwright already installed for web/) */
import { createRequire } from "node:module";
const { chromium } = createRequire(new URL("../../web/package.json", import.meta.url))("@playwright/test");

const SIZES = [[1920, 1080], [1440, 900], [1280, 800], [390, 844]];
const browser = await chromium.launch(), problems = [];
for (const dir of ["a", "b"]) for (const [width, height] of SIZES) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: width < 700 ? 2 : 1, reducedMotion: "reduce" });
  page.on("pageerror", e => problems.push(`${dir} ${width}: ${e.message}`));
  page.on("console", m => m.type() === "error" && problems.push(`${dir} ${width}: ${m.text()}`));
  for (const state of ["launch", "incident", "pending", "recovery", "evals"]) {
    await page.goto(new URL(`${dir}.html?shot#${state}`, import.meta.url).href);
    await page.reload();
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: new URL(`shots/${dir}-${state}-${width}.png`, import.meta.url).pathname.slice(process.platform === "win32" ? 1 : 0) });
    const found = await page.evaluate(() => {
      const lum = c => c.match(/[\d.]+/g).slice(0, 3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
        .reduce((s, v, i) => s + v * [.2126, .7152, .0722][i], 0);
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push("sideways overflow");
      for (const el of document.querySelectorAll("body *")) {
        const text = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join("");
        if (!text || !el.checkVisibility() || el.closest(".tip,svg,.switcher,pre")) continue;
        let bg = "rgb(9,9,11)";
        for (let n = el; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (/^rgb\(/.test(c)) { bg = c; break; } }
        const colour = getComputedStyle(el).color;
        if (!/^rgb\(/.test(colour)) continue;
        const [hi, lo] = [lum(colour), lum(bg)].sort((a, b) => b - a);
        if ((hi + .05) / (lo + .05) < 4.5) out.push(`contrast ${((hi + .05) / (lo + .05)).toFixed(2)} "${text.slice(0, 30)}"`);
      }
      for (const el of document.querySelectorAll("button,summary")) {
        const r = el.getBoundingClientRect();
        if (el.checkVisibility() && !el.closest(".switcher") && (r.width < 24 || r.height < 24)) out.push(`small target ${el.textContent.trim().slice(0, 20)}`);
      }
      return [...new Set(out)];
    });
    problems.push(...found.map(f => `${dir} ${state} ${width}: ${f}`));
  }
  await page.close();
}
await browser.close();
console.log(problems.length ? problems.join("\n") : "no problems found");
