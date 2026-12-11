// End-to-end journeys and accessibility checks, run locally with `npm run e2e` against the dev
// server and the DEV database branch (e2e/db.ts refuses anything else). Uses the installed Chrome,
// so no browser download is needed. Not part of CI: that would need a database.
import { defineConfig } from '@playwright/test'

const PORT = 5198

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/setup.ts',
  globalTeardown: './e2e/teardown.ts',
  fullyParallel: false,
  workers: 1, // the journeys share one test shopper
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    channel: 'chrome',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'mobile-320', testMatch: /a11y\.spec\.ts/, use: { viewport: { width: 320, height: 640 }, isMobile: false, hasTouch: true } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
  outputDir: 'e2e/.results',
})
