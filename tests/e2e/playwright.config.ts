import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 4194);
const chrome = devices['Desktop Chrome'];
const ALL_BROWSERS = /every-browser/;
const serve = (port: number, dist: string) => ({ command: 'pnpm run serve', url: `https://localhost:${port}`, ignoreHTTPSErrors: true, reuseExistingServer: !process.env.CI, env: { PORT: String(port), DIST: dist } });

export default defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 4 : 3,
  retries: 0,
  timeout: 20000,
  expect: { timeout: 8000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { ...chrome, baseURL: `https://localhost:${PORT}`, ignoreHTTPSErrors: true, trace: 'retain-on-failure', viewport: { width: 390, height: 844 } },
  // The room and the practice copy lean on what a browser can do, so they run in all three.
  projects: [
    { name: 'e2e' },
    { name: 'firefox', testMatch: ALL_BROWSERS, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    { name: 'webkit', testMatch: ALL_BROWSERS, use: { ...devices['Desktop Safari'], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [serve(PORT, 'dist-e2e'), serve(PORT + 1, 'dist-e2e-off')],
});
