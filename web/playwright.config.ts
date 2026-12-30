import { defineConfig, devices } from "@playwright/test";

// The same host name as the web server, so the session cookie is first-party.
const API = "http://localhost:8100";
const WEB = "http://localhost:3100";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  workers: 4, // more browsers than this contend badly on a laptop and time out on first load
  timeout: 60_000,
  // Screenshot baselines exist for Windows only; CI runs on Linux.
  testIgnore: process.env.CI ? /visual\.spec\.ts$/ : undefined,
  use: { baseURL: WEB, trace: "retain-on-failure" },
  projects: [
    { name: "unit", testMatch: /\.unit\.ts$/ },
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "mobile", use: devices["Pixel 7"] },
  ],
  // Own ports and never reuse, so tests can't hit a server you already have running.
  webServer: [
    {
      command: "uv run --no-project python -m uvicorn api.main:app --host 127.0.0.1 --port 8100",
      cwd: "..", url: `${API}/openapi.json`, reuseExistingServer: false,
      env: { SPECTRE_ORIGIN: WEB, SPECTRE_MANUAL_CLOCK: "1", SPECTRE_EVAL: "1", SPECTRE_EVAL_DIR: "web/test-results-evals",
        SPECTRE_DATA_DIR: "web/test-results-data", SPECTRE_MAX_RUNS: "200", SPECTRE_RUNS_PER_ADDRESS: "200", SPECTRE_VOICE_ENABLED: "" },
    },
    {
      command: "npx next build && npx next start --hostname localhost --port 3100",
      url: WEB, timeout: 180_000, reuseExistingServer: false,
      env: { NEXT_DIST_DIR: ".next-test", NEXT_PUBLIC_API_URL: API, NEXT_PUBLIC_VOICE_MOCK: "1", NEXT_PUBLIC_AGENT_ID: "" },
    },
  ],
});
