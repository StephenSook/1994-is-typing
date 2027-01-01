// The phone form and the proof page, heard with a real screen reader. VoiceOver starts only on a runner of GitHub (see below).
//   pnpm rehearse   the same walk with a stand-in for the voice. It checks this script, never the product's speech.
import { devices } from '@playwright/test';
import { withGuidepup } from '@guidepup/playwright';

const PORT = Number(process.env.PORT ?? 4316);
const real = process.env.READER === 'voiceover';
// It changes how the whole computer speaks and listens to keys. On a person's own Mac that is not ours to do, so nothing even loads there.
if (real && process.env.GITHUB_ACTIONS !== 'true') throw Error('VoiceOver is only started on a runner of GitHub. Here: pnpm rehearse');

const config = withGuidepup({
  testDir: '.',
  forbidOnly: !!process.env.CI,
  retries: 0,
  // VoiceOver needs a second or two for each step, and it speaks every word.
  timeout: real ? 6 * 60000 : 120000,
  globalTimeout: real ? 20 * 60000 : 0,
  expect: { timeout: 30000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: `https://localhost:${PORT}`, ignoreHTTPSErrors: true, trace: 'retain-on-failure' },
  projects: [
    { name: 'rules', testMatch: 'rules.spec.ts' },
    { name: 'webkit', testMatch: real ? ['probe.spec.ts', 'reader.spec.ts'] : 'reader.spec.ts', use: { ...devices['Desktop Safari'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: { command: 'pnpm --dir ../e2e run serve', url: `https://localhost:${PORT}`, ignoreHTTPSErrors: true, reuseExistingServer: false, env: { PORT: String(PORT), DIST: 'dist-e2e' } },
});
// A screen reader needs a window. The stand-in does not.
if (!real) for (const project of config.projects ?? []) project.use = { ...project.use, headless: true };
export default config;
