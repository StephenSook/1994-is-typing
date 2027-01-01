import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 4194);
const chrome = devices['Desktop Chrome'];
const ALL_BROWSERS = /every-browser/;
/** Whole runs of the learner. Each takes minutes on a hosted runner, so each browser has a job of its own there. */
const LEARN = /learn\.spec/;
/** A port that is taken stops the run. The server behind it can belong to another copy of this repo, and then its page would be tested. */
const serve = (port: number, dist: string) => ({ command: 'pnpm run serve', url: `https://localhost:${port}`, ignoreHTTPSErrors: true, reuseExistingServer: false, env: { PORT: String(port), DIST: dist } });

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: 3,
  retries: 0,
  // A hosted runner has four slow cores and no graphics chip, so there the room is drawn by the processor. The numbers for it are a guess until it has run there.
  timeout: process.env.CI ? 45000 : 20000,
  expect: { timeout: process.env.CI ? 15000 : 8000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { ...chrome, baseURL: `https://localhost:${PORT}`, ignoreHTTPSErrors: true, trace: 'retain-on-failure', viewport: { width: 390, height: 844 } },
  // The room and the practice copy lean on what a browser can do, so they run in all three.
  projects: [
    // These measure how fast a click is heard. Other browsers beside them on the same computer would be measured too.
    { name: 'e2e', grepInvert: /@alone/, testIgnore: LEARN },
    { name: 'alone', grep: /@alone/, testIgnore: LEARN, workers: 1 },
    { name: 'firefox', testMatch: ALL_BROWSERS, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    // Firefox on a computer whose graphics do not work at all.
    { name: 'firefox-no-graphics', testMatch: ALL_BROWSERS, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 }, launchOptions: { firefoxUserPrefs: { 'webgl.disabled': true } } } },
    { name: 'webkit', testMatch: ALL_BROWSERS, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
    { name: 'learn-chromium', testMatch: LEARN },
    { name: 'learn-firefox', testMatch: LEARN, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    { name: 'learn-webkit', testMatch: LEARN, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [serve(PORT, 'dist-e2e'), serve(PORT + 1, 'dist-e2e-off')],
});
