import { expect, test } from "@playwright/test";

// URL of the target server as seen by the APIWatch worker/backend.
const TARGET_URL = process.env.E2E_TARGET_URL ?? "http://127.0.0.1:4010/health";
// URL of the target server as seen by this test runner (to flip failure mode).
const CONTROL_URL = process.env.E2E_CONTROL_URL ?? "http://127.0.0.1:4010";

test.beforeEach(async ({ request }) => {
  await request.post(`${CONTROL_URL}/control/recover`);
});

test("setup, monitor, failure, incident and recovery", async ({ page, request }) => {
  // 1-3. Open APIWatch and complete the first-time setup (if this database is fresh).
  const name = `E2E target ${Date.now()}`;
  // Ask the API (rather than racing the client-side redirect) whether onboarding is pending.
  const status = await (await request.get("/api/auth/status")).json();
  const fresh = !status.onboarding_completed;
  await page.goto("/");
  if (fresh) await page.waitForURL(/\/setup$/);

  const fillMonitor = async () => {
    await page.getByLabel("Name", { exact: true }).fill(name);
    await page.getByLabel("URL", { exact: true }).fill(TARGET_URL);
    await page.getByLabel("Check interval").selectOption("60");
    await page.getByLabel("Retries before alerting").fill("0");
  };

  if (fresh) {
    await expect(page.getByRole("heading", { name: "Welcome to APIWatch" })).toBeVisible();
    await page.getByRole("button", { name: "Get started" }).click();
    // 4. Create a monitor that targets the local test server.
    await fillMonitor();
    await page.getByRole("button", { name: "Create monitor and continue" }).click();
    await expect(page.getByRole("heading", { name: "Configure alerts" })).toBeVisible();
    await page.getByRole("button", { name: "Skip notifications" }).click();
    await expect(page.getByText(`Monitoring ${name} every 1 min`)).toBeVisible();
    await page.getByRole("button", { name: "Go to dashboard" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
    await page.getByRole("link", { name }).first().click();
  } else {
    await page.goto("/monitors/new");
    await fillMonitor();
    await page.getByRole("button", { name: "Create monitor" }).click();
  }

  // The monitor detail page is open.
  await expect(page.getByRole("heading", { name })).toBeVisible();

  // 5-6. Manual check succeeds.
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText(/HTTP 200 in \d+ ms/)).toBeVisible();
  await expect(page.locator("[data-status=up]").first()).toBeVisible();

  // 7-8. Simulate a failure; a confirmed failure opens an incident.
  await request.post(`${CONTROL_URL}/control/fail`);
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText(/Unexpected HTTP status 503/).first()).toBeVisible();
  await expect(page.locator("[data-status=down]").first()).toBeVisible();

  await page.goto("/incidents?status=active");
  const row = page.getByRole("row").filter({ hasText: name });
  await expect(row).toBeVisible();
  await expect(row.getByText("open")).toBeVisible();
  await expect(row.getByText("Unexpected status code")).toBeVisible();

  // 9-10. Restore the target; the next successful check resolves the incident.
  await request.post(`${CONTROL_URL}/control/recover`);
  await page.goto("/monitors");
  await page.getByRole("link", { name }).first().click();
  await page.getByRole("button", { name: "Check now" }).click();
  await expect(page.getByText(/HTTP 200 in \d+ ms/)).toBeVisible();
  await expect(page.locator("[data-status=up]").first()).toBeVisible();

  await page.goto("/incidents?status=resolved");
  const resolved = page.getByRole("row").filter({ hasText: name });
  await expect(resolved).toBeVisible();
  await expect(resolved.getByText("resolved")).toBeVisible();
  await resolved.getByRole("link", { name }).click();
  await expect(page.getByText("Recovered automatically")).toBeVisible();

  // 11. Monitoring history contains the successful and failed checks.
  await page.goto("/monitors");
  await page.getByRole("link", { name }).first().click();
  const history = page.locator("table").filter({ hasText: "Result" }).first();
  await expect(history.getByText("Unexpected status").first()).toBeVisible();
  expect(await history.getByText("OK", { exact: true }).count()).toBeGreaterThanOrEqual(2);
});
