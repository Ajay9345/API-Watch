import { defineConfig, devices } from "@playwright/test";

// The APIWatch stack (frontend, backend, worker, postgres) must already be
// running - locally or via docker compose - at E2E_BASE_URL. The controllable
// target server is started here. See docs/development.md.
const targetPort = Number(process.env.TARGET_PORT ?? 4010);

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: process.env.E2E_SKIP_TARGET
    ? undefined
    : {
        command: `node e2e/target-server.mjs`,
        url: `http://127.0.0.1:${targetPort}/health`,
        reuseExistingServer: true,
        env: { TARGET_PORT: String(targetPort) },
      },
});
