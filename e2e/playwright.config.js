import { defineConfig, devices } from "@playwright/test";

// Browser tests for Steward Tree. Playwright starts the real API (with a fake
// S3 bucket, see support/api.mjs) and the Vite dev server, then runs every
// journey in Chromium (desktop and Android phone) and in WebKit, Safari's
// engine (desktop and iPhone).
//
// Run with ./test.sh (Docker), or see e2e/README.md to run it on your machine.
const API_PORT = process.env.E2E_API_PORT || "3100";
const WEB_PORT = process.env.E2E_WEB_PORT || "5174";

const database = {
  DB_HOST: process.env.DB_HOST || "localhost",
  DB_PORT: process.env.DB_PORT || "5435",
  POSTGRES_USER: process.env.POSTGRES_USER || "appuser",
  POSTGRES_PASSWORD: process.env.POSTGRES_PASSWORD || "apppassword",
  POSTGRES_DB: process.env.POSTGRES_DB || "e2e",
};

export default defineConfig({
  // the journeys share one database and one API, so they run one at a time
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", testDir: "./tests", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
    { name: "phone", testDir: "./tests", use: { ...devices["Pixel 7"] } },
    // Safari's engine (WebKit): many volunteers use iPhones, where every browser is Safari underneath
    { name: "desktop-safari", testDir: "./tests", use: { ...devices["Desktop Safari"], viewport: { width: 1280, height: 900 } } },
    { name: "iphone", testDir: "./tests", use: { ...devices["iPhone 14"] } },
    // signed-in Lighthouse audits (see lighthouse/signed-in.spec.js)
    { name: "lighthouse", testDir: "./lighthouse", timeout: 180_000 },
  ],
  webServer: [
    {
      command: "node support/reset-db.mjs && node support/api.mjs",
      url: `http://localhost:${API_PORT}/api/health`,
      env: { ...database, E2E_API_PORT: API_PORT, NODE_ENV: "development", ENABLE_TEST_LOGIN: "true" },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `npm --prefix ../frontend run dev -- --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: {
        API_PROXY_TARGET: `http://localhost:${API_PORT}`,
        VITE_ENABLE_TEST_LOGIN: "true",
        VITE_MATERIALS_API_ENABLED: "true",
      },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
