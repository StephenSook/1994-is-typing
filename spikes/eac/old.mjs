// One old DOS program at a time, unchanged, in js-dos in a headless browser.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const root = fileURLToPath(new URL('../..', import.meta.url));

const { chromium } = createRequire(join(root, 'tests/e2e/package.json'))('@playwright/test');
const { build } = await import(pathToFileURL(createRequire(join(root, 'apps/web/package.json')).resolve('vite')).href);
const out = mkdtempSync(join(tmpdir(), 'eac-'));
await build({ configFile: false, root: join(root, 'spikes/eac'), base: './', publicDir: false, logLevel: 'error', worker: { format: 'es' }, build: { target: 'es2022', outDir: out, assetsInlineLimit: 0 } });
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://x').pathname;
  try {
    const body = readFileSync(join(out, name === '/' ? 'index.html' : name));
    res.writeHead(200, { 'content-type': { '/': 'text/html', js: 'text/javascript' }[name === '/' ? '/' : name.split('.').at(-1)] ?? 'application/octet-stream' }).end(body);
  } catch { res.writeHead(404).end(); }
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const browser = await chromium.launch();
// The maths chip of this emulator is not exact enough: with it the program calls the tax number 111.222.399-12 wrong, which it took in the
// other emulator. NO87 is a name that the program itself looks for. It then counts without the chip.
const conf = (start, day) => `[dosbox]
machine=svga_s3
memsize=16
[cpu]
cycles=fixed 20000
[mixer]
nosound=true
[sblaster]
sbtype=none
[autoexec]
@echo off
mount c book
c:
date ${day}
config -securemode
set NO87=1
${start.split(';').join('\n')}
`;
export const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const KEYS = { Enter: [13, 0x1c], Esc: [27, 0x01], Backspace: [8, 0x0e], Insert: [0, 0x52], End: [0, 0x4f], Up: [0, 0x48], Left: [0, 0x4b], Right: [0, 0x4d], Down: [0, 0x50],
  Home: [0, 0x47], PageUp: [0, 0x49], PageDown: [0, 0x51], Delete: [0, 0x53], Tab: [9, 0x0f], ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`F${i + 1}`, [0, 0x3b + i]])) };
const ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'`", '\\zxcvbnm,./'];
const SCANS = Object.fromEntries(ROWS.flatMap((row, r) => [...row].map((c, i) => [c, [0x02, 0x10, 0x1e, 0x2b][r] + i])));
SCANS[' '] = 0x39;
const SHIFT = Object.fromEntries([...'!@#$%^&*()_+{}:"~|<>?'].map((c, i) => [c, "1234567890-=[];'`\\,./"[i]]));
const scanOf = (c) => SCANS[SHIFT[c] ?? c.toLowerCase()] ?? 0; // a letter above 126 has none

/** One computer with the files, and `start` typed. `letters` is the code page, `ignore` the cells that change by themselves. */
export async function computer(files, start, { toByte, toLetter }, ignore = [], day = '12-31-2026') {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.title === 'ready');
  await page.evaluate(([f, c]) => window.start(f, c), [files.map(([n, b]) => [n, b.toString('base64')]), conf(start, day)]);
  const look = () => page.evaluate(() => window.look());
  const quiet = new Set(ignore.flatMap(([r, c, n]) => Array.from({ length: n }, (_, i) => r * 80 + c + i)));
  /** The screen, after nothing moved on it for a moment. */
  const still = async (ms = 300) => {
    let last = '';
    let since = 0;
    let moved = new Set();
    let before;
    let at; // the cash register also lends its cursor to its clock
    for (let end = performance.now() + 60000, half = end - 30000; performance.now() < end; await wait(20)) {
      const now = await look();
      if (performance.now() > half) { half = end; moved = new Set(); }
      now?.cells.forEach((c, i) => { if (before && !quiet.has(i) && before.cells[i] !== c) moved.add(`${Math.floor(i / 80)}:${i % 80}`); });
      if (now && before && String(now.cursor) !== String(before.cursor)) moved.add('cursor');
      before = now;
      if (now && !quiet.has(now.cursor[0] * 80 + now.cursor[1])) at = now.cursor;
      const say = JSON.stringify(now && [now.cells.filter((_, i) => !quiet.has(i)), at, now.waiting]);
      if (!now || now.waiting || say !== last) { last = say; since = performance.now(); } else if (performance.now() - since > ms) {
        return { ...now, cursor: at ?? now.cursor, lines: Array.from({ length: 25 }, (_, r) => now.cells.slice(r * 80, r * 80 + 80).map(toLetter).join('')) };
      }
    }
    throw new Error(`the screen did not stand still, ${[...moved].slice(0, 40)} moved${before?.waiting ? ', and keys wait' : ''}`);
  };
  const shows = async (words) => {
    for (let i = 0; i < 40; i++) { const s = await still(); if (s.lines.some((l) => l.includes(words))) return s; }
    throw new Error(`waited for ${words}:\n${(await still()).lines.join('\n')}`);
  };
  /** As `shows`, for a picture that never stands still. */
  const until = async (words) => {
    for (const end = performance.now() + 60000; performance.now() < end; await wait(50)) {
      const now = await look();
      if (now && Array.from({ length: 25 }, (_, r) => now.cells.slice(r * 80, r * 80 + 80).map(toLetter).join('')).some((l) => l.includes(words))) return;
    }
    throw new Error(`${words} never came`);
  };
  const press = async (letter, scan) => { await page.evaluate(([l, s]) => window.press(l, s), [letter, scan]); };
  const type = async (text) => { for (const c of text) { await press(toByte(c), scanOf(c)); await still(); } };
  return {
    still, shows, until, type, letter: (c) => press(toByte(c), scanOf(c)), close: () => page.close(), key: (name) => press(...KEYS[name]),
    files: async () => (await page.evaluate(() => window.files())).map(([n, b]) => [n, Buffer.from(b, 'base64')]),
  };
}
export async function end() { await browser.close(); server.close(); rmSync(out, { recursive: true }); }
