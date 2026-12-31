// Builds the page twice: dist-e2e is the real one with the address of the test server, dist-e2e-off is the real one as it is today, without any address.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const build = (outDir: string, env: Record<string, string>) => promisify(execFile)('pnpm', ['exec', 'vite', 'build', '--outDir', outDir, '--logLevel', 'warn'], {
  cwd: join(import.meta.dirname, '../../apps/web'), env: { ...process.env, VITE_BACKEND_URL: '', VITE_BACKEND_KEY: '', VITE_GATE_URL: '', ...env },
});
const said = await Promise.all([build('dist-e2e', { VITE_BACKEND_URL: '/data', VITE_BACKEND_KEY: 'test', VITE_GATE_URL: '/gate' }), build('dist-e2e-off', {})]);
for (const { stdout, stderr } of said) process.stderr.write(stdout + stderr);
