import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

const [api, web] = base.webServer as Exclude<typeof base.webServer, undefined | { command: string }>;

// Same servers as the tests, but with the real 5x clock.
export default defineConfig({
  ...base,
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  projects: [{ name: "perf", testMatch: /\.perf\.ts$/, use: devices["Desktop Chrome"] }],
  webServer: [{ ...api, env: { SPECTRE_ORIGIN: api.env!.SPECTRE_ORIGIN, SPECTRE_DATA_DIR: api.env!.SPECTRE_DATA_DIR, SPECTRE_SPEED: "5" } }, web],
});
