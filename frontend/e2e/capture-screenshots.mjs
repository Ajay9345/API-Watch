// Capture README/website screenshots from a RUNNING APIWatch instance with real data.
//   cd frontend && node e2e/capture-screenshots.mjs
// Env: APIWATCH_URL (default http://localhost:3000), MONITOR_ID (monitor for the detail page),
//      APIWATCH_USER / APIWATCH_PASSWORD when authentication is enabled.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.APIWATCH_URL ?? "http://localhost:3000";
const MONITOR = process.env.MONITOR_ID ?? "";
const root = path.resolve(path.dirname(decodeURIComponent(new URL(import.meta.url).pathname)), "../..");
const outDirs = [path.join(root, "docs/screenshots"), path.join(root, "website/public/screenshots")];
outDirs.forEach((d) => fs.mkdirSync(d, { recursive: true }));

const pages = [
  ["dashboard", "/"],
  ["monitors", "/monitors"],
  ["monitor", MONITOR ? `/monitors/${MONITOR}` : null],
  ["incidents", "/incidents"],
  ["analytics", "/analytics"],
].filter(([, p]) => p);

const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, colorScheme: theme });
  await ctx.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const page = await ctx.newPage();
  if (process.env.APIWATCH_PASSWORD) {
    await page.goto(`${BASE}/login`);
    await page.getByLabel("Username").fill(process.env.APIWATCH_USER ?? "admin");
    await page.getByLabel("Password").fill(process.env.APIWATCH_PASSWORD);
    await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  }
  for (const [name, p] of pages) {
    await page.goto(`${BASE}${p}`);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(1200); // let charts finish their entry animation
    const buf = await page.screenshot();
    for (const d of outDirs) fs.writeFileSync(path.join(d, `${name}-${theme}.png`), buf);
    console.log(`${name}-${theme}.png`);
  }
  await ctx.close();
}
await browser.close();
