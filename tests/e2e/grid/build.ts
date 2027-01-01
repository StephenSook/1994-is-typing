// Stamp only a clean build. The page includes this commit in its metadata,
// so a worker cannot accidentally identify an old dist by its own checkout.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const cwd = resolve(import.meta.dirname, '../../..');
function revision() {
  const git = (...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  if (git('status', '--porcelain')) throw Error('Commit changes before building the grid');
  return git('rev-parse', 'HEAD');
}

const build = revision();
const out = process.env.GRID;
if (!out) throw Error('Set GRID to a fresh directory');
mkdirSync(out, { recursive: true });
if (readdirSync(out).length) throw Error('Use an empty grid directory');
const run = Date.now();
execFileSync('pnpm', ['--filter', 'e2e', 'page'], { cwd, stdio: 'inherit', env: { ...process.env, COMMIT_ID: build } });
if (revision() !== build) throw Error('Source changed during build');
const json = JSON.stringify({ build, run });
writeFileSync(join(out, 'build.json'), json, { flag: 'wx' });
console.warn('GRID_RUN=' + run);
