// What does Camera 3 itself do with accented letters in its index by name, EAC(NOME_SOCIO)? This saves invented members in the
// unchanged program, each on a copy of the clean book, and keeps every byte that changed.
//   pnpm exec node spikes/eac/run.mjs control            the save that is kept in crates/check/tests/saves/camera3.json, once more, to the byte
//   pnpm exec node spikes/eac/run.mjs write [id ...]     all saves, or only these, into crates/check/tests/saves/
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const saves = join(root, 'crates/check/tests/saves');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
const here = join(root, 'programs/camera3');
const [map, manifest] = ['map', 'manifest'].map((n) => json(join(here, `${n}.json`)));
const folder = (name, list) => list.map((n) => [n, readFileSync(join(here, name, n))]);
const fixed = folder('files', Object.keys(manifest.fixedFiles));
const clean = folder('book', manifest.bookFiles);

/** Table 860 from byte 80 on, as Python has it. */
const HIGH = 'ÇüéâãàÁçêÊèÍÔìÃÂÉÀÈôõòÚùÌÕÜ¢£Ù₧ÓáíóúñÑªº¿Ò¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0';
assert.equal(HIGH.length, 128);
const toByte = (c) => { const i = HIGH.indexOf(c); if (i >= 0) return 128 + i; assert(c.charCodeAt(0) < 128, c); return c.charCodeAt(0); };
const toLetter = (b) => (b > 127 ? HIGH[b - 128] : b < 32 ? ' ' : String.fromCharCode(b));
const hex = (b) => Buffer.from(b).toString('hex');

// ---------- what is typed ----------
const LETTERS = 'áàâãéêíóôõúüç';
const person = (name, cpf = '11122239912') => ({
  name, address: 'RUA DO EXEMPLO, 7', district: 'CENTRO', city: 'CAMPINAS', state: 'SP', postcode: '13010', phone: '5550199', cpf, id: '1099',
  birthday: '05/06/62', person1: '', person2: '', person3: '', person4: '',
});
const jobs = [];
const add = (id, name, more = {}) => jobs.push({ id: `camera3-eac-${id}`, values: person(name, more.cpf), ...more });
// Each letter once at the first place, and all letters of its kind in the middle.
[...LETTERS + LETTERS.toUpperCase()].forEach((c, i) => add(String(i + 1).padStart(2, '0'), `${c}B${c} SAMPLE ${i < LETTERS.length ? LETTERS : LETTERS.toUpperCase()} X`));
add('plain', 'abcdefghijklmnopqrstuvwxyz SAMPLE');
add('others', 'SAMPLE èìòùñÑÈÌÒÙ¢£ªº¿½¼¡«»');
// Two names that differ only by an accent, one after the other in one book, both ways round.
add('pair-1', 'SAMPLE, JOSE ABACATE');
add('pair-2', 'SAMPLE, JOSÉ ABACATE', { on: 'camera3-eac-pair-1', cpf: '11122240090' });
add('pair-3', 'SAMPLE, JOSÉ ABACATE');
add('pair-4', 'SAMPLE, JOSE ABACATE', { on: 'camera3-eac-pair-3', cpf: '11122240090' });
// The same pair with a small letter, and the same name twice, to see what else the index leaves out.
add('pair-5', 'SAMPLE, JOSé ABACATE', { on: 'camera3-eac-pair-1', cpf: '11122240090' });
add('pair-6', 'SAMPLE, JOSE ABACATE', { on: 'camera3-eac-pair-1', cpf: '11122240090' });
// The four signs that wait for the next letter. `typed` is what is pressed, and the name is what the box shows after it.
add('dead-1', undefined, { typed: "SAMPLE 'a'e'i'o'u'c'A'E'I'O'U'C X" });
add('dead-2', undefined, { typed: 'SAMPLE `a`A^a^e^o^A^E^O~a~o~A~O X' });
add('dead-3', undefined, { typed: 'SAMPLE "u"U^u~n X' });

// ---------- the old computer ----------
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
const conf = `[dosbox]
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
date 12-31-2026
config -securemode
set CLIPPER=F40
set NO87=1
CAM3.EXE
`;
const wait = (ms) => new Promise((done) => { setTimeout(done, ms); });
const KEYS = { Enter: [13, 0x1c], Right: [0, 0x4d], Down: [0, 0x50] };
const ROWS = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'`", '\\zxcvbnm,./'];
const SCANS = Object.fromEntries(ROWS.flatMap((row, r) => [...row].map((c, i) => [c, [0x02, 0x10, 0x1e, 0x2b][r] + i])));
SCANS[' '] = 0x39;
const SHIFT = Object.fromEntries([...'!@#$%^&*()_+{}:"~|<>?'].map((c, i) => [c, "1234567890-=[];'`\\,./"[i]]));
const scanOf = (c) => SCANS[SHIFT[c] ?? c.toLowerCase()] ?? 0; // a letter above 126 has none

/** One computer with the program on a copy of `book`, as far as its password question. */
async function computer(book) {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => document.title === 'ready');
  await page.evaluate(([f, c]) => window.start(f, c), [[...fixed, ...book].map(([n, b]) => [n, b.toString('base64')]), conf]);
  const look = () => page.evaluate(() => window.look());
  /** The screen, after nothing moved on it for 300 ms. */
  const still = async () => {
    let last = '';
    let since = 0;
    for (const end = performance.now() + 60000; performance.now() < end; await wait(20)) {
      const now = await look();
      const say = JSON.stringify(now && [now.cells, now.cursor, now.waiting]);
      if (!now || now.waiting || say !== last) { last = say; since = performance.now(); } else if (performance.now() - since > 300) {
        return { ...now, lines: Array.from({ length: 25 }, (_, r) => now.cells.slice(r * 80, r * 80 + 80).map(toLetter).join('')) };
      }
    }
    throw new Error('the screen did not stand still');
  };
  const shows = async (words) => {
    for (let i = 0; i < 40; i++) { const s = await still(); if (s.lines.some((l) => l.includes(words))) return s; }
    throw new Error(`waited for ${words}:\n${(await still()).lines.join('\n')}`);
  };
  const press = async (letter, scan) => { await page.evaluate(([l, s]) => window.press(l, s), [letter, scan]); };
  const type = async (text) => { for (const c of text) { await press(toByte(c), scanOf(c)); await still(); } };
  return {
    still, shows, type, close: () => page.close(), key: (name) => press(...KEYS[name]),
    files: async () => (await page.evaluate(() => window.files())).map(([n, b]) => [n, Buffer.from(b, 'base64')]),
  };
}
const steps = async (pc, list) => {
  for (const { press, waitFor } of list) {
    if (waitFor) await pc.shows(waitFor); else await pc.still();
    await (press.key ? pc.key(press.key) : pc.type(press.text));
  }
};
const cellsOf = (screen, [r, c, n]) => screen.cells.slice(r * 80 + c, r * 80 + c + n);
const trimmed = (b) => { const s = [...b]; while (s.at(-1) === 32) s.pop(); while (s[0] === 32) s.shift(); return s; };
const shownIn = (screen, box) => {
  const say = trimmed(cellsOf(screen, box.at)).map(toLetter).join('');
  return box.mask ? [...cellsOf(screen, box.at).map(toLetter)].filter((_, i) => box.mask[i] === '9').join('').trim() : say;
};

// ---------- the files ----------
/** The same number as crates/check gives: each name and each file with its length in front. */
function bookSha(files) {
  const h = createHash('sha256');
  for (const [name, bytes] of [...files].sort(([a], [b]) => (a < b ? -1 : 1))) for (const part of [Buffer.from(name), bytes]) { const n = Buffer.alloc(8); n.writeBigUInt64LE(BigInt(part.length)); h.update(n).update(part); }
  return h.digest('hex');
}
/** The book after a save that is kept already. */
function kept(id) {
  const { sha, changes } = json(join(saves, `${id}.json`));
  const files = clean.map(([name, bytes]) => [name, (changes[name] ?? []).reduce((b, [at, text]) => {
    const now = Buffer.alloc(Math.max(b.length, at + text.length / 2));
    b.copy(now);
    Buffer.from(text, 'hex').copy(now, at);
    return now;
  }, bytes)]);
  assert.equal(bookSha(files), sha);
  return files;
}
/** Where two files differ. Changes less than 8 bytes apart are told as one. */
function ranges(a, b) {
  const found = [];
  for (let i = 0; i < b.length; i++) if (i >= a.length || a[i] !== b[i]) { if (found.length && i - found.at(-1)[1] < 8) found.at(-1)[1] = i + 1; else found.push([i, i + 1]); }
  return found.map(([x, y]) => [x, hex(b.subarray(x, y))]);
}
function table(d) {
  const [start, size] = [d.readUInt16LE(8), d.readUInt16LE(10)];
  const columns = [];
  for (let at = 32, from = 1; d[at] !== 13; at += 32) { const name = d.subarray(at, at + 11).toString('latin1').replace(/\0.*$/s, ''); columns.push([name, from, d[at + 16]]); from += d[at + 16]; }
  return Array.from({ length: d.readUInt32LE(4) }, (_, i) => Object.fromEntries(columns.map(([n, f, l]) => [n, d.subarray(start + i * size + f, start + i * size + f + l)])));
}
/** All keys of the one index in the file, in its order, from the left page to the right. */
function keysOf(d) {
  const inner = (at) => { const [kind, count] = [d.readUInt16LE(at), d.readUInt16LE(at + 2)]; return { kind, count }; };
  const leaf = (at, length) => {
    const { count } = inner(at);
    const [mask, , , bits, same, , size] = [d.readUInt32LE(at + 14), 0, 0, d[at + 20], d[at + 21], d[at + 22], d[at + 23]];
    let end = at + 512;
    let before = Buffer.alloc(0);
    return Array.from({ length: count }, (_, i) => {
      const item = d.readUIntLE(at + 24 + i * size, size);
      const row = item & mask;
      const rest = Math.floor(item / 2 ** bits);
      const [dup, trail] = [rest & d[at + 18], Math.floor(rest / 2 ** same) & d[at + 19]];
      const fresh = length - dup - trail;
      end -= fresh;
      before = Buffer.concat([before.subarray(0, dup), d.subarray(end, end + fresh)]);
      return { row, key: before };
    });
  };
  const all = (at, length) => {
    if (inner(at).kind & 2) return leaf(at, length);
    return Array.from({ length: inner(at).count }, (_, i) => d.readUInt32BE(at + 12 + i * (length + 8) + length + 4)).flatMap((next) => all(next, length));
  };
  const [tag] = leaf(d.readUInt32LE(0), d.readUInt16LE(12)); // the list of names has one name
  const words = d.subarray(tag.row + 512, tag.row + 1024).toString('latin1').split('\0')[0];
  return { rule: words, unique: !!(d[tag.row + 14] & 1), keys: all(d.readUInt32LE(tag.row), d.readUInt16LE(tag.row + 12)) };
}

async function one({ id, values, typed, on }, done) {
  const book = on ? done.get(on) ?? kept(on) : clean;
  const began = performance.now();
  const pc = await computer(book);
  try {
    await steps(pc, [...map.startKeys, ...map.pathKeys]);
    let s = await pc.shows(map.expectTitle.text);
    let steady; // the cursor and the letters after each press of the name
    for (const box of map.boxes) {
      const want = values[box.key];
      for (let i = 0; i < 9 && !(s.cursor[0] === box.at[0] && s.cursor[1] >= box.at[1] && s.cursor[1] < box.at[1] + box.at[2]); i++) { await pc.key('Enter'); s = await pc.still(); }
      if (box.key === 'name') {
        steady = [];
        for (const c of typed ?? want) { await pc.type(c); const now = await pc.still(); steady.push([c, toByte(c).toString(16), trimmed(cellsOf(now, box.at)).map(toLetter).join('')]); }
        values.name = trimmed(cellsOf(await pc.still(), box.at)).map(toLetter).join('');
        if (!typed && values.name !== want) console.log(`${id}: the box shows ${values.name}, typed was ${want}`);
      } else if (want) await pc.type(want);
      s = await pc.still();
      if (s.cursor[0] === box.at[0] && s.cursor[1] >= box.at[1] && s.cursor[1] <= box.at[1] + box.at[2]) await pc.key('Enter');
      s = await pc.still();
      assert.equal(shownIn(s, box), values[box.key], `${id} ${box.key}, cursor ${s.cursor}\n${s.lines.join('\n')}`);
    }
    await steps(pc, map.endKeys);
    // The program may say something here that it never said before, so the screen is kept when the question does not come.
    s = await pc.shows(map.afterSaveAnswers[0].whenShown);
    for (const { key } of map.afterSaveAnswers[0].press) { await pc.key(key); await pc.still(); }
    await steps(pc, map.openRow.keys);
    s = await pc.still();
    const again = Object.fromEntries(map.boxes.map((b) => [b.key, shownIn(s, b)]));
    const ms = Math.round(performance.now() - began);
    const disk = await pc.files();
    for (const [name, bytes] of fixed) assert(disk.find(([n]) => n === name)[1].equals(bytes), `${name} is changed`);
    const files = manifest.bookFiles.map((name) => [name, disk.find(([n]) => n === name)[1]]);
    assert.equal(disk.length, fixed.length + files.length, `new files: ${disk.map(([n]) => n)}`);
    done.set(id, files);
    const of = (list, name) => list.find(([n]) => n === name)[1];
    const [old, rows] = [book, files].map((f) => table(of(f, map.file)));
    const key = String(rows.at(-1).NUME_SOCIO).trim();
    const save = {
      run: { values, again, ms }, rows: old.length, key, parent: bookSha(book), sha: bookSha(files),
      fields: Object.fromEntries(map.boxes.map((b) => [b.key, hex(trimmed(rows.at(-1)[b.column]))])),
      changes: Object.fromEntries(files.filter(([n, b]) => !b.equals(of(book, n))).map(([n, b]) => [n, ranges(of(book, n), b)])),
    };
    const index = keysOf(of(files, 'SOCIOS01.CDX'));
    const entry = index.keys.find((k) => k.row === rows.length);
    // `ranges` tells no file that became shorter.
    assert(files.every(([n, b]) => b.length >= of(book, n).length));
    return { save, steady, extra: { rows: rows.length, rule: index.rule, unique: index.unique, keys: index.keys.length, name: hex(rows.at(-1).NOME_SOCIO), key: entry && hex(entry.key), order: index.keys.map((k) => k.row) } };
  } finally { await pc.close(); }
}

const [what, ...only] = process.argv.slice(2);
let bad = 0;
try {
  if (what === 'control') {
    const kept = json(join(saves, 'camera3.json'));
    const { save } = await one({ id: 'control', values: { ...kept.run.values } }, new Map());
    console.log(save.sha === kept.sha ? 'SAME' : 'NOT THE SAME', save.sha, kept.sha);
    if (save.sha !== kept.sha) { bad++; console.log(JSON.stringify([save.changes, kept.changes])); }
  } else if (what === 'write') {
    const done = new Map();
    const told = only.length ? json(join(saves, 'camera3-eac.json')) : { made: 'spikes/eac/run.mjs', saves: {} };
    for (const job of jobs.filter((j) => !only.length || only.includes(j.id.replace('camera3-eac-', '')))) {
      try {
        const { save, steady, extra } = await one(job, done);
        writeFileSync(join(saves, `${job.id}.json`), `${JSON.stringify(save, null, 2)}\n`);
        told.saves[job.id] = { on: job.on ?? 'the clean book', parent: save.parent, sha: save.sha, typed: job.typed ?? job.values.name, shown: save.run.values.name, reopened: save.run.again.name, ...extra, presses: job.typed ? steady : undefined };
        console.log('kept', job.id, save.run.values.name, '|', extra.name, '|', extra.key ?? 'NO KEY', extra.keys, 'keys of', extra.rows, 'rows');
      } catch (error) { bad++; told.saves[job.id] = { stopped: error.message.split('\n')[0] }; console.log('STOPPED', job.id, error.message); }
    }
    writeFileSync(join(saves, 'camera3-eac.json'), `${JSON.stringify(told, null, 1)}\n`);
  } else { bad++; console.log('control or write'); }
} finally { await browser.close(); server.close(); rmSync(out, { recursive: true }); }
process.exit(bad ? 1 : 0);
