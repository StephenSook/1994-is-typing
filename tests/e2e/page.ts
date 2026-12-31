// Builds the page twice: dist-e2e is the real one with the address of the test server, dist-e2e-off is the real one as it is today, without any address.
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';

const build = (outDir: string, env: Record<string, string>) => promisify(execFile)('pnpm', ['exec', 'vite', 'build', '--outDir', outDir, '--logLevel', 'warn'], {
  cwd: join(import.meta.dirname, '../../apps/web'), env: { ...process.env, VITE_BACKEND_URL: '', VITE_BACKEND_KEY: '', VITE_GATE_URL: '', ...env },
});
// One after the other: vite refuses a second build of the same project while the first one runs.
for (const [outDir, env] of [['dist-e2e', { VITE_BACKEND_URL: '/data', VITE_BACKEND_KEY: 'test', VITE_GATE_URL: '/gate' }], ['dist-e2e-off', {}]] as const) {
  const { stdout, stderr } = await build(outDir, env);
  process.stderr.write(stdout + stderr);
}
