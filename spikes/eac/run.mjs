// What does Camera 3 itself do with accented letters in its index by name, EAC(NOME_SOCIO)? This saves invented members in the
// unchanged program, each on a copy of the clean book, and keeps every byte that changed.
//   pnpm exec node spikes/eac/run.mjs control            the save that is kept in crates/check/tests/saves/camera3.json, once more, to the byte
//   pnpm exec node spikes/eac/run.mjs write [id ...]     all saves, or only these, into crates/check/tests/saves/,
//                                                        and the screens of two of them into crates/mobile/tests/recorded/
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computer, end, root } from './old.mjs';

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
// What somebody writes as Maria and as José comes from our form in capitals. Each screen is kept too, for the test of the phone's gate.
add('maria', 'SAMPLE, MARIA', { film: true });
add('jose', 'SAMPLE, JOSÉ', { film: true });
// Signs and digits, each at two different places at least, and the letters around them differ so that each byte of the key has its place.
add('sign-1', 'A.B-C,D, E/F&G(H)I[J]K{L}M  N O');
add('sign-2', '{Z}Y  X[W]V(U)&T/S, R,Q-P.O N');
add('sign-3', '0A1B2C3D4E5F6G7H8I9J SAMPLE');
add('sign-4', 'SAMPLE 9 K8L7M6N5O4P3Q2R1S0T');
add('sign-5', '!A"B#C$D%E*F+G:H;I=J?K@L\\M_N|O<P>');
add('sign-6', '>Z<Y|X_W\\V@U?T=S;R:Q+P*O%N$M#L"K!');
add('sign-7', undefined, { typed: ' SAMPLE, ANA' });
add('sign-8', undefined, { typed: '  .SAMPLE, ANA' });
add('sign-9', 'JOSE A. SILVA');
add('sign-10', 'ANA-MARIA SILVA');
add('sign-11', 'VIDEO 2000');
add('sign-12', undefined, { typed: "D'AVILA, SAMPLE" });
// Can the box hold an apostrophe at all? Before a space, before letters that take no accent, twice, before a sign and a digit.
add('sign-13', undefined, { typed: "SAMPLE ' X 'B''C '.'-'1'2 Y" });
add('sign-14', undefined, { typed: "'S'T ''  ',SAMPLE' " });
// The other three that wait, twice and before a space, as the apostrophe came out of two.
add('sign-15', undefined, { typed: 'SAMPLE ``A ^^B ~~C ` D ^ E ~ F' });
add('sign-16', undefined, { typed: '~~X ^^Y ``Z ~. ^- `5 SAMPLE' });
// Names that differ only in a sign, one after the other in one book.
const SECOND = '11122240090';
add('sign-pair-1', 'A. SILVA');
add('sign-pair-2', 'A SILVA', { on: 'camera3-eac-sign-pair-1', cpf: SECOND });
add('sign-pair-3', 'A SILVA');
add('sign-pair-4', 'A. SILVA', { on: 'camera3-eac-sign-pair-3', cpf: SECOND });
add('sign-pair-5', 'ANA MARIA SILVA', { on: 'camera3-eac-sign-10', cpf: SECOND });
add('sign-pair-6', 'JOSE A.  SILVA', { on: 'camera3-eac-sign-9', cpf: SECOND });
// The four signs that wait for the next letter. `typed` is what is pressed, and the name is what the box shows after it.
add('dead-1', undefined, { typed: "SAMPLE 'a'e'i'o'u'c'A'E'I'O'U'C X" });
add('dead-2', undefined, { typed: 'SAMPLE `a`A^a^e^o^A^E^O~a~o~A~O X' });
add('dead-3', undefined, { typed: 'SAMPLE "u"U^u~n X' });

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

/** Writes down each key after the start, as the phone's gate would send it, and the whole screen that came after it. */
function recorder(pc) {
  const list = [];
  let box;
  const add = async (key) => {
    const s = await pc.still();
    const last = list.at(-1);
    if (key?.text && last?.key?.text && last.box === box) list.pop(), key = { text: last.key.text + key.text };
    list.push({ key, box, cells: s.cells, colours: s.colours });
  };
  const { key, type } = pc;
  return {
    begin: async () => {
      await add(undefined);
      pc.key = async (name) => { await key(name); await add({ key: name }); };
      pc.type = async (text) => { await type(text); await add({ text }); };
    },
    at: (name) => { box = name; },
    /** Only the lines that changed, as letters and colours. */
    told: () => list.map((now, i) => ({ ...(now.key && { key: now.key }), rows: Object.fromEntries(Array.from({ length: 25 }, (_, r) => [r, ['cells', 'colours'].map((k) => hex(now[k].slice(r * 80, r * 80 + 80)))]).filter(([r, [cells, colours]]) => !i || cells !== hex(list[i - 1].cells.slice(r * 80, r * 80 + 80)) || colours !== hex(list[i - 1].colours.slice(r * 80, r * 80 + 80)))) })),
  };
}
async function one({ id, values, typed, on, film }, done) {
  const book = on ? done.get(on) ?? kept(on) : clean;
  const began = performance.now();
  const pc = await computer([...fixed, ...book], manifest.start.command, { toByte, toLetter });
  try {
    await steps(pc, map.startKeys);
    const recorded = film && recorder(pc);
    await pc.shows(map.pathKeys[0].waitFor);
    await recorded?.begin();
    await steps(pc, map.pathKeys);
    let s = await pc.shows(map.expectTitle.text);
    let stands = ''; // the name with the spaces in front of it
    let steady; // the cursor and the letters after each press of the name
    for (const box of map.boxes) {
      const want = values[box.key];
      recorded?.at(box.key);
      for (let i = 0; i < 9 && !(s.cursor[0] === box.at[0] && s.cursor[1] >= box.at[1] && s.cursor[1] < box.at[1] + box.at[2]); i++) { await pc.key('Enter'); s = await pc.still(); }
      if (box.key === 'name' && !film) {
        steady = [];
        for (const c of typed ?? want) { await pc.type(c); const now = await pc.still(); steady.push([c, toByte(c).toString(16), trimmed(cellsOf(now, box.at)).map(toLetter).join('')]); }
        values.name = trimmed(cellsOf(await pc.still(), box.at)).map(toLetter).join('');
        stands = cellsOf(await pc.still(), box.at).map(toLetter).join('').trimEnd();
        if (!typed && values.name !== want) console.log(`${id}: the box shows ${values.name}, typed was ${want}`);
      } else if (want) await pc.type(want);
      s = await pc.still();
      if (s.cursor[0] === box.at[0] && s.cursor[1] >= box.at[1] && s.cursor[1] <= box.at[1] + box.at[2]) await pc.key('Enter');
      s = await pc.still();
      assert.equal(shownIn(s, box), values[box.key], `${id} ${box.key}, cursor ${s.cursor}\n${s.lines.join('\n')}`);
    }
    recorded?.at('end');
    await steps(pc, map.endKeys);
    // The program may say something here that it never said before, so the screen is kept when the question does not come.
    s = await pc.shows(map.afterSaveAnswers[0].whenShown);
    for (const { key } of map.afterSaveAnswers[0].press) { await pc.key(key); await pc.still(); }
    await steps(pc, map.openRow.keys);
    s = await pc.still();
    const again = Object.fromEntries(map.boxes.map((b) => [b.key, shownIn(s, b)]));
    // A space in front belongs to the name.
    if (/^ /.test(typed ?? values.name)) again.name = cellsOf(s, map.boxes[0].at).map(toLetter).join('').trimEnd();
    if (film) writeFileSync(join(root, 'crates/mobile/tests/recorded', `${id.replace('-eac', '')}.json`), `${JSON.stringify({ values, screens: recorded.told() })}\n`);
    if (/^ /.test(typed ?? values.name)) values.name = stands;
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
    const told = { made: 'spikes/eac/run.mjs', saves: {} };
    for (const job of jobs.filter((j) => !only.length || only.includes(j.id.replace('camera3-eac-', '')))) {
      try {
        const { save, steady, extra } = await one(job, done);
        writeFileSync(join(saves, `${job.id}.json`), `${JSON.stringify(save, null, 2)}\n`);
        told.saves[job.id] = { on: job.on ?? 'the clean book', parent: save.parent, sha: save.sha, typed: job.typed ?? job.values.name, shown: save.run.values.name, reopened: save.run.again.name, ...extra, presses: job.typed ? steady : undefined };
        console.log('kept', job.id, save.run.values.name, '|', extra.name, '|', extra.key ?? 'NO KEY', extra.keys, 'keys of', extra.rows, 'rows');
      } catch (error) { bad++; told.saves[job.id] = { stopped: error.message.split('\n')[0] }; console.log('STOPPED', job.id, error.message); }
    }
    // Read only now: two runs side by side each put their own saves in.
    if (only.length) told.saves = { ...json(join(saves, 'camera3-eac.json')).saves, ...told.saves };
    writeFileSync(join(saves, 'camera3-eac.json'), `${JSON.stringify(told, null, 1)}\n`);
  } else { bad++; console.log('control or write'); }
} finally { await end(); }
process.exit(bad ? 1 : 0);
