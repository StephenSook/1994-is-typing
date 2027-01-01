import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests',
  testMatch: 'pages.spec.ts',
  forbidOnly: true,
  timeout: 120000,
  use: { baseURL: 'http://127.0.0.1:4196/1994-is-typing/', viewport: { width: 390, height: 844 } },
  projects: (['chromium', 'firefox', 'webkit'] as const).map(browserName => ({ name: browserName, use: { browserName } })),
  webServer: {
    command: 'python3 -m http.server 4196 --bind 127.0.0.1 --directory ../../apps/web/dist-pages',
    port: 4196,
    stderr: 'ignore',
  },
});
