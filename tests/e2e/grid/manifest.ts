import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export function manifest(out: string) {
  const { build, run } = JSON.parse(readFileSync(join(out, 'build.json'), 'utf8')) as { build: string; run: number };
  if (!/^[0-9a-f]{40}$/.test(build)) throw Error('Invalid build');
  if (!Number.isSafeInteger(run) || run < 1 || process.env.GRID_RUN !== String(run))
    throw Error('Set GRID_RUN to the number printed by the build to continue this run');
  return { build, run };
}
