// What do two old programs write later on? Two questions of the checker, answered by the unchanged programs on throw-away copies:
//   pnpm exec node spikes/eac/after.mjs runs     the cash register counts something in KEYSHOP.POS at 0 and at 627: what comes after 255?
//   pnpm exec node spikes/eac/after.mjs later    the same register: the number 10000, the day after a sale, and our entry after a sale
//   pnpm exec node spikes/eac/after.mjs rounds   the same register after 19999 and after 32766 starts and sales
//   POSCONFG=FILE pnpm exec node spikes/eac/after.mjs shops    the same register: long names of the shop, typed into its own setup program
//   pnpm exec node spikes/eac/after.mjs names    Camera 3, two members with one name: does the second get its key when the first goes away?
// Each step is kept in crates/check/tests/saves/. `from` names the save before it, and `set` the bytes that we put in ourselves before the start.
// `sizes` has the new length of a file that grew, shrank or is new. A name that ends with a slash is a folder.
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bookSha, hex, keysOf, ranges, table, toByte, toLetter } from './files.mjs';
import { computer, end, root, wait } from './old.mjs';

const saves = join(root, 'crates/check/tests/saves');
const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
function program(id) {
  const here = join(root, 'programs', id);
  const [map, manifest] = ['map', 'manifest'].map((n) => json(join(here, `${n}.json`)));
  const folder = (name, list) => list.map((n) => [n, readFileSync(join(here, name, n))]);
  return { map, manifest, fixed: folder('files', Object.keys(manifest.fixedFiles)), clean: folder('book', manifest.bookFiles), clock: map.maskedCells.filter(([r]) => !map.boxes.some((b) => b.at[0] === r)) };
}
/** The book with the changes of a kept save. */
function apply(files, { sha, set = [], sizes = {}, changes }) {
  const old = new Map(files.map(([name, bytes]) => [name, Buffer.from(bytes)]));
  for (const [file, at, bytes] of set) Buffer.from(bytes, 'hex').copy(old.get(file), at);
  for (const name of Object.keys(changes)) if (!old.has(name)) old.set(name, Buffer.alloc(0));
  const now = [...old].map(([name, bytes]) => [name, (changes[name] ?? []).reduce((b, [at, text]) => {
    const next = Buffer.alloc(Math.max(b.length, at + text.length / 2));
    b.copy(next);
    Buffer.from(text, 'hex').copy(next, at);
    return next;
  }, bytes).subarray(0, sizes[name])]);
  assert.equal(bookSha(now), sha);
  return now;
}
const of = (files, name) => files.find(([n]) => n === name)?.[1];
/** Keeps one step. A file that is new is told whole, and one that became shorter with its new length. */
function keep(id, { from, set, did, saw }, fixed, before, disk, more) {
  for (const [name, bytes] of fixed) assert(of(disk, name).equals(bytes), `${name} is changed`);
  const after = disk.filter(([n]) => !of(fixed, n));
  const gone = before.filter(([n]) => !of(after, n)).map(([n]) => n);
  const save = {
    from, set, did, saw, ...more, parent: bookSha(before), sha: bookSha(after),
    sizes: Object.fromEntries(after.filter(([n, b]) => b.length !== of(before, n)?.length).map(([n, b]) => [n, b.length])), gone: gone.length ? gone : undefined,
    changes: Object.fromEntries(after.filter(([n, b]) => !of(before, n)?.equals(b)).map(([n, b]) => [n, ranges(of(before, n) ?? Buffer.alloc(0), b)])),
  };
  writeFileSync(join(saves, `${id}.json`), `${JSON.stringify(save, null, 2)}\n`);
  console.log('kept', id, JSON.stringify(more), JSON.stringify(saw), 'files', Object.keys(save.changes).join(' '), JSON.stringify(save.sizes), gone.join(' '));
  return after;
}
const line = (s, words) => s.lines.find((l) => l.includes(words))?.replace(/[─-╿]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- the cash register ----------
const register = () => program('dhpos');
const COUNTS = ['KEYSHOP.POS', [0, 627]];
const counts = (files) => COUNTS[1].map((at) => hex(of(files, COUNTS[0]).subarray(at, at + 4)));
/** Starts the program on these files and stands in front of its list of jobs. */
async function open({ manifest, fixed, clock }, book, day) {
  const pc = await computer([...fixed, ...book], manifest.start.command, { toByte, toLetter }, clock, day);
  await pc.until('Press any key');
  await pc.key('Enter');
  await pc.shows('Enter opening cash fund');
  await wait(400);
  await pc.key('Enter');
  await pc.shows('APRINT6.EXE is running');
  await wait(400);
  await pc.key('Enter');
  await pc.shows('File Maintenance');
  await wait(600);
  return pc;
}
/** The files, when two looks two seconds apart find the same. The register writes some of them again from the start, and a look can come in between. */
async function settled(pc) {
  let last = await pc.files();
  for (let i = 0; i < 20; i++) {
    await wait(2000);
    const now = await pc.files();
    if (bookSha(now) === bookSha(last)) return now;
    console.log('the files still changed', last.filter(([n, b]) => !of(now, n)?.equals(b)).map(([n, b]) => `${n} ${b.length} to ${of(now, n)?.length}`).join());
    last = now;
  }
  throw new Error('the files never stood still');
}
/** Sells tea cups for cash. */
async function sell(pc, { quantity, cash }) {
  const press = async (key, ms = 900) => { await (key === 'Enter' ? pc.key(key) : pc.type(key)); await wait(ms); return pc.still(); };
  await press('1');
  const number = line(await press('Enter'), 'PURCHASE');
  await press('900001');
  await press('Enter');
  await press('Enter');
  if (quantity !== '1') await press(quantity);
  await press('Enter');
  const bill = line(await press('+'), 'TOTAL DUE:  ');
  await press('1');
  await press('Enter');
  await press(cash);
  const change = line(await press('Enter', 3000), 'Change:');
  await press('Enter', 1500);
  await pc.shows('File Maintenance');
  return [number, bill, change];
}
const START = 'start the program, Enter three times, until its list of jobs stands';
/** Starts again and again on the disk that the start before left. */
function rows(p) {
  return async (name, start, list) => {
    let from = 'the clean book';
    let book = p.clean;
    let set = start && (Array.isArray(start[0]) ? start : COUNTS[1].map((at) => [at, start])).map(([at, bytes]) => [COUNTS[0], at, hex(bytes)]);
    for (const [i, sells] of list.entries()) {
      const before = book.map(([n, b]) => [n, Buffer.from(b)]);
      for (const [file, at, bytes] of set ?? []) Buffer.from(bytes, 'hex').copy(of(before, file), at);
      const id = `dhpos-runs-${name}-${i + 1}`;
      const pc = await open(p, before);
      try {
        const did = [START];
        const saw = [];
        if (sells) { saw.push(...await sell(pc, sells)); did.push(`sell ${sells.quantity} of 900001 for cash: 1, Enter, 900001, Enter twice, ${sells.quantity === '1' ? '' : `${sells.quantity}, `}Enter, +, 1, Enter, ${sells.cash}, Enter, Enter`); }
        else { await pc.type('1'); await wait(600); }
        let disk = await settled(pc);
        if (!sells) { await pc.key('Enter'); await wait(900); saw.push(line(await pc.still(), 'PURCHASE')); did.push('the files are read here', 'then 1, Enter, only to see the number of the next sale'); }
        did.push('the computer is switched off');
        disk = disk.map(([n, b]) => [n, Buffer.from(b)]);
        book = keep(id, { from, set, did, saw }, p.fixed, before, disk, { counter: { before: counts(before), after: counts(disk) } });
      } finally { await pc.close(); }
      [from, set] = [id, undefined];
    }
  };
}
const ONE = { quantity: '1', cash: '200' };
async function runs() {
  const row = rows(register());
  await row('254', [254, 0], [false, false, false, ONE, false]);
  await row('767', [254, 2], [false, false, ONE]);
  await row('32766', [254, 127], [false, false]);
  await row('65534', [254, 255], [false, false]);
}

/** Books that a shop has after many starts: the printed number, the round that it is in, and the number that goes on. */
async function rounds() {
  const row = rows(register());
  await row('round-2', [[0, [0x0f, 0x27]], [79, [1]], [627, [0x1f, 0x4e]]], [false, false]);
  const round = of(apply(register().clean, json(join(saves, 'dhpos-runs-round-2-1.json'))), 'KEYSHOP.POS')[79];
  console.log('the round after 19999:', round);
  await row('round-3', [[0, [0xce, 0x0a]], [79, [round === 2 ? 3 : round]], [627, [0xfe, 0x7f]]], [false, false]);
}
/** Names of a shop, typed into the setup program of the register itself. It is not in this repo, because one of its pages shows the private address
 *  of the maker. POSCONFG=FILE names it, from the package that programs/dhpos/SOURCE.md links to. Then the register starts once. */
async function shops() {
  const p = register();
  const SETUP = 'POSCONFG.EXE';
  const setup = { ...p, fixed: [...p.fixed, [SETUP, readFileSync(process.env.POSCONFG)]] };
  const places = (files) => ({ 'POLE.DAT 0 to 39': hex(of(files, 'POLE.DAT').subarray(0, 40)), 'KEYSHOP.POS 26 to 51': hex(of(files, 'KEYSHOP.POS').subarray(26, 52)) });
  const texts = (files) => [of(files, 'POLE.DAT').subarray(0, 40), of(files, 'KEYSHOP.POS').subarray(26, 52)].map((b) => `[${[...b].map(toLetter).join('')}]`).join(' ');
  for (const [id, name] of [['20', 'SAMPLE SHOP MNOPQRST'], ['21', 'SAMPLE SHOP MNOPQRSTU'], ['26', 'SAMPLE SHOP MNOPQRSTUVWXYZ'], ['space', ' SAMPLE SHOP B']]) {
    const before = p.clean.map(([n, b]) => [n, Buffer.from(b)]);
    let book;
    const pc = await computer([...setup.fixed, ...before], SETUP, { toByte, toLetter });
    try {
      for (let i = 0; i < 7; i++) { await wait(900); await pc.still(); await pc.key('Enter'); }
      await pc.shows('Passwords & Name');
      for (const k of ['Right', 'Down', 'Down', 'Down', 'Tab', 'Enter', 'Enter']) { await wait(900); await pc.still(); await pc.key(k); }
      await pc.shows('REGISTER NAME:');
      await pc.type(name);
      const box = line(await pc.still(), 'REGISTER NAME:');
      await pc.key('Esc');
      await pc.shows('Passwords & Name');
      await wait(900);
      const top = line(await pc.still(), 'Register name');
      await pc.key('F1');
      await wait(2500);
      const end = (await pc.still()).lines.map((l) => l.trim()).filter(Boolean).slice(-2);
      const disk = (await settled(pc)).map(([n, b]) => [n, Buffer.from(b)]);
      console.log(texts(before), texts(disk), box, '|', top, '|', end);
      book = keep(`dhpos-name-${id}-1`, { from: 'the clean book', did: [`the setup program of the register, page "Passwords & Name", the name "${name}" over the old one, Esc, F1`, 'the computer is switched off'], saw: [box, top] },
        setup.fixed, before, disk, { name, before: places(before), after: places(disk) });
    } finally { await pc.close(); }
    const on = await open(p, book);
    try {
      const saw = (await on.still()).lines.filter((l) => l.includes('SAMPLE')).slice(0, 2).map((l) => l.trim());
      const disk = (await settled(on)).map(([n, b]) => [n, Buffer.from(b)]);
      console.log(texts(disk), saw);
      keep(`dhpos-name-${id}-2`, { from: `dhpos-name-${id}-1`, did: [START, 'the computer is switched off'], saw }, p.fixed, book, disk, { name, before: places(book), after: places(disk) });
    } finally { await on.close(); }
  }
}
async function later() {
  const p = register();
  await rows(p)('9998', [0x0e, 0x27], [false, false, false]);
  await rows(p)('sale-of-500', undefined, [{ quantity: '500', cash: '80000' }, false]);
  await rows(p)('sale-of-2', undefined, [{ quantity: '2', cash: '500' }, false]);
  let sold = p.clean;
  for (let i = 1; i < 5; i++) sold = apply(sold, json(join(saves, `dhpos-runs-254-${i}.json`)));
  const from = 'dhpos-runs-254-4';
  const step = async (id, day, did, act) => {
    const pc = await open(p, sold, day);
    try {
      const { saw, more } = await act(pc);
      const disk = await settled(pc);
      keep(id, { from, did: [...did, 'the computer is switched off'], saw }, p.fixed, sold, disk, { day, ...more, counter: { before: counts(sold), after: counts(disk) } });
    } finally { await pc.close(); }
  };
  await step('dhpos-after-sale-next-day', '01-01-2027', [`the old computer says January 1, 2027, the sale was on December 31, 2026`, START], async (pc) => ({ saw: [line(await pc.still(), '2027')] }));
  await step('dhpos-after-sale-entry', '12-31-2026', [START, 'our entry, with the keys of the map: 3, Enter, 2, Enter, End, Down, the five boxes, Esc'], async (pc) => {
    const { values } = json(join(saves, 'dhpos.json')).run;
    const inside = (s, [r, c, n]) => s.cursor[0] === r && s.cursor[1] >= c && s.cursor[1] <= c + n;
    for (const { press, waitFor } of p.map.pathKeys) { if (waitFor) await pc.shows(waitFor); await wait(600); await (press.key ? pc.key(press.key) : pc.type(press.text)); }
    for (const box of p.map.boxes) {
      let s = await pc.still();
      for (let i = 0; i < 9 && !inside(s, box.at); i++) { await pc.key('Enter'); s = await pc.still(); }
      assert(inside(s, box.at), `${box.key}\n${s.lines.join('\n')}`);
      await pc.type(values[box.key]);
      if (inside(await pc.still(), box.at)) await pc.key('Enter');
    }
    const s = await pc.still();
    const saw = [s.lines[p.map.boxes[0].at[0]], s.lines[p.map.boxes[0].at[0] - 1]].map((l) => l.replace(/[─-╿]+/g, ' ').replace(/\s+/g, ' ').trim());
    await pc.key('Esc');
    await pc.still(600);
    return { saw, more: { values } };
  });
}

// ---------- two members with one name ----------
const NAME = 'SAMPLE, JOSE ABACATE';
async function names() {
  const p = program('camera3');
  const first = 'camera3-eac-pair-1';
  const second = 'camera3-eac-pair-6'; // 23 and 24 have the same name, and only 23 is in the index
  const two = apply(apply(p.clean, json(join(saves, `${first}.json`))), json(join(saves, `${second}.json`)));
  const keys = (files) => {
    const rows = table(of(files, 'SOCIOS.DBF'));
    const told = (name) => { const k = keysOf(of(files, name)); return k.keys.map(({ row }) => [row, rows[row - 1] && Number(String(rows[row - 1].NUME_SOCIO))]); };
    const byName = keysOf(of(files, 'SOCIOS01.CDX')).keys;
    return {
      rows: rows.length, members: rows.slice(20).map((r) => `${r.NUME_SOCIO} ${r.NOME_SOCIO}`.trim()),
      byName: byName.length, jose: byName.filter(({ key }) => String(key).includes('JOSE')).map(({ row, key }) => ({ row, member: Number(String(rows[row - 1].NUME_SOCIO)), bytes: hex(key), text: String(key) })),
      byNumber: told('SOCIOS02.CDX').slice(20),
    };
  };
  const start = async (book) => {
    const pc = await computer([...p.fixed, ...book], p.manifest.start.command, { toByte, toLetter });
    await pc.shows('DIGITE A SENHA');
    await pc.type('MASTER');
    await pc.shows('MOVIMENTOS');
    return pc;
  };
  const press = async (pc, ...list) => { for (const k of list) { await pc.still(); await (/^[A-Z][a-z]/.test(k) ? pc.key(k) : pc.type(k)); } return pc.still(500); };
  /** Looks for the name in the page "Modificações", and in the list by name of "Informações". */
  const look = async (book) => {
    const pc = await start(book);
    try {
      const s = await press(pc, 'Right', 'Down', 'Enter', NAME, 'Enter');
      const found = line(s, 'Nome Nao Encontrado') ?? line(s, 'NOME  :');
      return [`search for ${NAME}: ${found}`, ...await listed(book)];
    } finally { await pc.close(); }
  };
  const listed = async (book) => {
    const pc = await start(book);
    try {
      await press(pc, 'Right', 'Down', 'Down', 'Enter', 'Down', 'Enter');
      const list = [];
      for (let i = 0; i < 3; i++) { list.push(...(await pc.still()).lines.filter((l) => l.includes(' JOSE '))); await pc.key('PageDown'); }
      return [...new Set(list.map((l) => `list by name: ${l.replace(/[│║]/g, ' ').replace(/\s+/g, ' ').trim()}`))];
    } finally { await pc.close(); }
  };
  const run = async (id, from, before, did, act) => {
    const pc = await start(before);
    let disk;
    try { await act(pc); disk = await pc.files(); } finally { await pc.close(); }
    const book = disk.filter(([n]) => !of(p.fixed, n));
    return keep(id, { from, did, saw: await look(book) }, p.fixed, before, disk, { index: { before: keys(before), after: keys(book) } });
  };
  console.log('before', JSON.stringify(await look(two)));
  const ORGANIZE = ['MOVIMENTOS, Utilitários, Organizar Arquivos'];
  const organize = async (pc) => { const s = await press(pc, 'Down', 'Down', 'Down', 'Enter'); assert(line(s, 'Organizar Arquivos'), s.lines.join('\n')); await pc.key('Enter'); await wait(4000); await pc.shows('Reindexa todos'); };
  const renamed = await run('camera3-same-name-edit', second, two, ['SOCIOS, Modificações', `${NAME}, Enter: member 23 comes`, 'write SAMPLE, JOSE CAMELIA over the name', 'Enter through all boxes, Confirmar', 'no other member: Não'], async (pc) => {
    let s = await press(pc, 'Right', 'Down', 'Enter', NAME, 'Enter');
    assert.match(line(s, 'NOME  :'), /JOSE ABACATE NUMERO: 00023/);
    await press(pc, 'SAMPLE, JOSE CAMELIA', 'Enter');
    for (let i = 0; i < 20; i++) { s = await pc.still(); if (line(s, 'Confirmar')) break; await pc.key('Enter'); }
    await press(pc, 'Enter');
    await pc.shows('DESEJA MODIFICAR MAIS UM SOCIO');
    await press(pc, 'Right', 'Enter');
    await wait(800);
  });
  await run('camera3-same-name-edit-organize', 'camera3-same-name-edit', renamed, ORGANIZE, organize);
  const without = await run('camera3-same-name-delete', second, two, ['SOCIOS, Exclusões', '23, Enter: member 23 comes', 'Confirma a Exclusão: S', 'any key, back to the list of jobs'], async (pc) => {
    const s = await press(pc, 'Right', 'Up', 'Enter', '23', 'Enter');
    assert.match(line(s, 'NOME  :'), /JOSE ABACATE NUMERO: 00023/);
    await press(pc, 'S');
    await wait(1500);
    await press(pc, 'Enter');
    await wait(1500);
  });
  await run('camera3-same-name-delete-organize', 'camera3-same-name-delete', without, ORGANIZE, organize);
  await run('camera3-same-name-organize', second, two, ORGANIZE, organize);
}

let bad = 0;
try { await { runs, later, rounds, shops, names }[process.argv[2]](); } catch (error) { bad++; console.log('STOPPED', error.stack); }
await end();
process.exit(bad);
