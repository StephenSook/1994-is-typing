// The twin: a plain typer beside ours. Real browser, real old program, nothing recorded.
//   make prove                                  runs everything and prints the table
//   pnpm exec node bench/twin/run.mjs --write   the same, and keeps it as the third run in docs/results/. Only once, and only from a clean commit
//   pnpm exec node bench/twin/run.mjs trial     a short run with other entries, to see that the harness works
//   pnpm exec node bench/twin/run.mjs tune      the search for the pauses of the plain typer
/* eslint-disable no-console */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { cpus, loadavg, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { FAULTS } from './jobs.ts';
import { began, compare, notPlanted, table, withRun, wrongJudge } from './report.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { chromium } = createRequire(join(root, 'tests/e2e/package.json'))('@playwright/test');
const { build } = await import(pathToFileURL(createRequire(join(root, 'apps/web/package.json')).resolve('vite')).href);
const here = join(root, 'bench/twin');
/** The first two runs are kept as they were. What ships is compared with the newest run that is kept. */
const FIRST = join(root, 'docs/results/twin.json');
const SECOND = join(root, 'docs/results/twin-2.json');
const THIRD = join(root, 'docs/results/twin-3.json');
const PAGE = join(root, 'docs/results/twin.md');
const ROUNDS = 3;

const today = () => new Date().toISOString().slice(0, 10);
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
let commit;
/** The page as it was before this run. */
let page;
if (process.argv[2] === '--write') {
  const no = existsSync(THIRD) ? 'docs/results/twin-3.json is there. The first whole run after the rule counts, so it is never written over.'
    : git('status', '--porcelain') ? 'Something here is not committed, so nobody could say what was measured.'
      : !withRun(readFileSync(PAGE, 'utf8'), '', 'third') ? 'docs/results/twin.md has no rule for a third run.' : '';
  if (no) { console.error(no); process.exit(2); }
  commit = git('rev-parse', 'HEAD');
  // The line comes first and the result takes its place. So a run that somebody stops, or that breaks, cannot be repeated unseen.
  page = readFileSync(PAGE, 'utf8');
  const say = (why) => { writeFileSync(PAGE, withRun(page, began(today(), commit, why), 'third')); };
  say();
  process.on('uncaughtExceptionMonitor', (error) => { say(error instanceof Error ? error.message : String(error)); });
}

const out = mkdtempSync(join(tmpdir(), 'twin-'));
/** Only the old computer's worker gets another driver. Every other file of ours finds the real one. */
const between = () => ({
  name: 'twin-driver', enforce: 'pre',
  resolveId: (name, from) => (name === './driver' && from?.split('?')[0].endsWith('/src/local/pc.worker.ts') ? join(here, 'driver.ts') : null),
});
await build({
  configFile: false, root: here, base: './', publicDir: false, logLevel: 'error', plugins: [between()],
  worker: { format: 'es', plugins: () => [between()] },
  build: { target: 'es2022', outDir: out, emptyOutDir: true, assetsInlineLimit: 0 },
});
const TYPES = { html: 'text/html', js: 'text/javascript' };
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname;
  try {
    const body = readFileSync(join(out, name === '/' ? 'index.html' : name));
    res.writeHead(200, { 'content-type': TYPES[name === '/' ? 'html' : name.split('.').at(-1)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((done, fail) => { server.on('error', fail); server.listen(Number(process.env.PORT ?? 0), '127.0.0.1', done); });
const browser = await chromium.launch();

/** Every run gets a browser that has never seen this page. */
async function ask(name, value) {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page:', e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.waitForFunction(() => document.title === 'ready');
    return await page.evaluate(([n, v]) => window.twin[n](v), [name, value]);
  } finally { await context.close(); }
}
/** Both sides run inside one call, one straight after the other, so they meet the same load. It is written down. */
async function loaded(name, value) {
  const before = loadavg()[0];
  const result = await ask(name, value);
  return { ...result, load: { before, after: loadavg()[0], cores: cpus().length } };
}
const count = (runs, what) => runs.filter((r) => r.outcome === what).length;

let bad = false;
try {
  const only = process.argv[2];
  if (only === 'tune') {
    const ladder = process.argv[3] ? process.argv.slice(3) : ['0/0/0', '5/20/50', '10/50/100', '20/100/200', '30/150/300', '50/200/500', '100/400/1000'];
    for (const pace of ladder.map((t) => t.split('/').map(Number)).map(([letter, box, screen]) => ({ letter, box, screen }))) {
      const runs = [];
      let ms = 0;
      for (let i = 0; i < 4; i++) { const { sides } = await ask('tune', pace); runs.push(...sides.plain.runs); ms += sides.plain.ms; }
      console.log(`${pace.letter}/${pace.box}/${pace.screen} ms, load ${loadavg()[0].toFixed(1)}: ${count(runs, 'right')} of ${runs.length} right, ${Math.round(ms / runs.length)} ms an entry, with taking the files out and checking`);
      for (const w of new Set(runs.flatMap((r) => (r.outcome === 'right' ? [] : [`entry ${r.job}: ${r.dropped} keys lost. ${r.wrong.join('; ') || 'not in the book'}`])))) console.log(`  ${w}`);
    }
  } else if (only === 'trial' && process.argv[3]) console.log(JSON.stringify(await loaded('trial', process.argv[3]), null, 1));
  else {
    // A trial runs the same way with the tuning entries, once, and is not kept. It shows that the harness works.
    const trial = only === 'trial';
    const about = await ask('about');
    const controls = await ask('controls');
    // A judge that refuses a right book, or takes a wrong one, measures nothing. Then nothing starts.
    const misjudged = wrongJudge(controls);
    if (misjudged.length) throw new Error(`The judge is wrong about ${misjudged.join('; ')}`);
    const rounds = [];
    for (let i = 0; i < (trial ? 1 : ROUNDS); i++) {
      rounds.push(await loaded(trial ? 'tryRound' : 'round', i + 1));
      const { plain, ours } = rounds[i].sides;
      console.error(`round ${i + 1}: plain ${count(plain.runs, 'right')} of ${plain.runs.length}, ours ${count(ours.runs, 'right')} of ${ours.runs.length}`);
    }
    const faults = [];
    for (const { id, name, cases } of FAULTS) {
      const runs = [];
      for (const c of cases) {
        const run = await loaded(trial ? 'trial' : 'fault', c.id);
        const no = notPlanted(c, run);
        if (no.length) throw new Error(`This run shows nothing. ${no.join('; ')}`);
        runs.push(run);
      }
      faults.push({ id, name, cases: runs });
      console.error(`${name}: plain ${runs.map((r) => r.plain.outcome).join(', ')} | ours ${runs.map((r) => r.ours.outcome).join(', ')}`);
    }
    const result = { about: { ...about, label: 'The plain typer is a common method, rebuilt by us. No person typed.', browser: `Chromium ${browser.version()}`, computer: cpus()[0].model, ranOn: today(), rounds: ROUNDS, ...(commit && { commit }) }, controls, rounds, faults, person: null };
    const text = table(result, commit ? 'Results of the third run' : 'Results', commit ? 'twin-3.json' : 'the kept file');
    console.log(text);
    if (commit) {
      writeFileSync(THIRD, `${JSON.stringify(result, null, 1)}\n`);
      writeFileSync(PAGE, withRun(page, text, 'third'));
    } else if (!trial) {
      const kept = [THIRD, SECOND, FIRST].find((file) => existsSync(file));
      const name = kept.slice(root.length);
      const other = compare(JSON.parse(readFileSync(kept, 'utf8')), result);
      console.log(other.length ? `\nNot the same as ${name}:\n${other.map((o) => `- ${o}`).join('\n')}` : `\nEvery outcome and every book is the same as in ${name}.`);
      bad = other.length > 0;
    }
  }
} finally {
  await browser.close();
  server.close();
  rmSync(out, { recursive: true });
}
process.exit(bad ? 1 : 0);
