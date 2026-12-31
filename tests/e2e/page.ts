// Builds the page the tests open: the same build as the real one, only with the address of the test server.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

execFileSync('pnpm', ['exec', 'vite', 'build', '--outDir', 'dist-e2e', '--logLevel', 'warn'], {
  cwd: join(import.meta.dirname, '../../apps/web'), stdio: 'inherit',
  env: { ...process.env, VITE_BACKEND_URL: '/data', VITE_BACKEND_KEY: 'test', VITE_GATE_URL: '/gate' },
});
