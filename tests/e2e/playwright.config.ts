import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 4194);
const chrome = devices['Desktop Chrome'];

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
  projects: [{ name: 'e2e', testIgnore: /pictures/ }, { name: 'pictures', testMatch: /pictures/ }],
  webServer: { command: 'pnpm run serve', url: `https://localhost:${PORT}`, ignoreHTTPSErrors: true, reuseExistingServer: !process.env.CI, env: { PORT: String(PORT) } },
});
