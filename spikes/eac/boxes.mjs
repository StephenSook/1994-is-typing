// What does each text box of our five programs make of small letters? Each letter is typed into the box of the unchanged program, read from
// its screen and wiped again. Then a few small letters stay there, the record is saved, and the file is read.
//   pnpm exec node spikes/eac/boxes.mjs [id ...]     into spikes/eac/boxes.json
// And does the name index of Alankar and fluxo-caixa change a byte? Two names with signs, digits and accents, and how they stand in the index:
//   pnpm exec node spikes/eac/boxes.mjs keys         into spikes/eac/keys.json
/* eslint-disable no-console */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { computer, end, root, wait } from './old.mjs';

const json = (path) => JSON.parse(readFileSync(path, 'utf8'));
/** Each code page from byte 80 on, as Python has it. */
const HIGH = {
  cp437: "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0",
  cp850: "ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´\u00ad±‗¾¶§÷¸°¨·¹³²■\u00a0",
  cp860: "ÇüéâãàÁçêÊèÍÔìÃÂÉÀÈôõòÚùÌÕÜ¢£Ù₧ÓáíóúñÑªº¿Ò¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■\u00a0",
};
const AZ = 'abcdefghijklmnopqrstuvwxyz';
const ACCENTS = 'áàâãäéêíóôõöúüçñ';
/** What the other boxes need. A text box that the program checks gets these in small letters, every other one gets a to z. */
const OTHER = {
  sccv: { code: '23', postcode: '13010000', state: 'sp', phone: '00195550199', rg: '1112223990', cic: '11122233399099', birthday: '05/06/62', group: 'N' },
  alankar: { client: 'MISC', pincode: '600020' },
  camera3: { state: 'sp', postcode: '13010', phone: '5550199', cpf: '11122239912', birthday: '05/06/62' },
  dhpos: { stock: '900099', tax: '0', price: '4.50', sale: '3.95' },
  fluxo: { number: '1001', agency: '101', opening: '1234,56', now: '987,65', since: '05/06/2027' },
};
const NAMES = { alankar: ['name', 'ADDRESS.CDX'], fluxo: ['account', 'BANCONT.NTX'] };
/** Letters that both code pages have. */
const SIGNS = [" Z.Y-X'W,V, U/T&S(R)Q[P]  O", '01234567890 \u00e1\u00e0\u00e2\u00e9\u00ea\u00ed\u00f3\u00f4\u00fa\u00fc\u00e7\u00f1\u00c9\u00dc\u00c7\u00d1'];
const hex = (b) => Buffer.from(b).toString('hex');
function table(d) {
  const [start, size] = [d.readUInt16LE(8), d.readUInt16LE(10)];
  const columns = [];
  for (let at = 32, from = 1; d[at] !== 13; at += 32) { const name = d.subarray(at, at + 11).toString('latin1').replace(/\0.*$/s, ''); columns.push([name, from, d[at + 16]]); from += d[at + 16]; }
  return Array.from({ length: d.readUInt32LE(4) }, (_, i) => Object.fromEntries(columns.map(([n, f, l]) => [n, d.subarray(start + i * size + f, start + i * size + f + l)])));
}
/** Without the empty cells around it. The cash register fills an empty box with the sign 16 hex. */
const trimmed = (b) => { const s = [...b]; while (s.length && [0, 22, 32].includes(s.at(-1))) s.pop(); while ([22, 32].includes(s[0])) s.shift(); return s; };

async function one(id, name) {
  const here = join(root, 'programs', id);
  const [map, form, manifest] = ['map', 'form', 'manifest'].map((n) => json(join(here, `${n}.json`)));
  const high = HIGH[map.text.input.table];
  const toByte = (c) => { const i = high.indexOf(c); if (i >= 0) return 128 + i; assert(c.charCodeAt(0) < 128, c); return c.charCodeAt(0); };
  const toLetter = (b) => (b > 127 ? high[b - 128] : b < 32 ? ' ' : String.fromCharCode(b));
  const folder = (name, list) => list.map((n) => [n, readFileSync(join(here, name, n))]);
  const book = folder('book', manifest.bookFiles);
  // Clocks and pictures of the program, as the map has them. Not in the lines of the boxes.
  const clock = map.maskedCells.filter(([r]) => !map.boxes.some((b) => b.at[0] === r));
  const pc = await computer([...folder('files', Object.keys(manifest.fixedFiles)), ...book], manifest.start.command, { toByte, toLetter }, clock);
  const plain = form.fields.filter((f) => f.kind === 'text' && !f.box.mask).map((f) => f.key);
  const answered = [];
  /** A question of the program that the map knows. */
  const ask = async () => {
    const s = await pc.still();
    const q = map.afterSaveAnswers.find((a) => s.lines.some((l) => l.includes(a.whenShown)));
    if (!q) return false;
    answered.push(q.whenShown);
    for (const p of q.press) { await (p.key ? pc.key(p.key) : pc.type(p.text)); await pc.still(); }
    return true;
  };
  const steps = async (list, shows = pc.shows) => {
    for (const { press, waitFor } of list) {
      while (shows === pc.shows && await ask()); // eslint-disable-line no-empty
      if (waitFor) await shows(waitFor);
      await wait(300); // the cash register throws keys away that come right after its menu
      await (press.key ? pc.key(press.key) : pc.type(press.text));
    }
  };
  const inside = (s, [r, c, n]) => s.cursor[0] === r && s.cursor[1] >= c && s.cursor[1] <= c + n;
  const cells = (s, [r, c, n]) => s.cells.slice(r * 80 + c, r * 80 + c + n);
  const found = {};
  try {
    await steps(map.startKeys, pc.until); // one of them has a picture that moves
    await steps(map.pathKeys);
    const todo = [...map.boxes];
    for (let turn = 0; todo.length; turn++) {
      assert(turn < 60, `${id}: boxes left ${todo.map((b) => b.key)}\n${(await pc.still()).lines.join('\n')}`);
      if (await ask()) continue;
      let s = await pc.still();
      const box = todo[0];
      if (!inside(s, box.at)) { if (!map.boxes.some((b) => inside(s, b.at)) || map.maskedCells.some((m) => m[0] && inside(s, m))) await pc.key('Enter'); continue; }
      todo.shift();
      const size = Math.min(box.at[2], box.maxBytes);
      let typed = OTHER[id][box.key] ?? '';
      const named = name && box.key === NAMES[id][0];
      if (named) typed = name;
      else if (name && plain.includes(box.key)) typed ||= 'X';
      if (!name && plain.includes(box.key)) {
        const letters = {};
        for (const c of AZ + [...ACCENTS].filter((a) => high.includes(a)).join('')) {
          const before = String(cells(s, box.at));
          await pc.letter(c);
          s = await pc.still(80);
          const shown = trimmed(cells(s, box.at)); // the stock number grows from the right
          assert(shown.length < 2, `${id} ${box.key}: ${c} shows ${hex(shown)}`);
          letters[c] = shown.length ? toLetter(shown[0]) : 'refused';
          await pc.key('Backspace');
          s = await pc.still(80);
          assert.equal(String(cells(s, box.at)), before, `${id} ${box.key}: ${c} was not wiped`);
        }
        typed ||= AZ.slice(0, Math.min(size - 2, 26)) + 'é';
        found[box.key] = { column: box.column, letters, typed: hex([...typed].map(toByte)) };
      }
      await pc.type(typed);
      s = await pc.still();
      if (inside(s, box.at)) { await pc.key('Enter'); s = await pc.still(); }
      if (named) found.name = { typed: hex([...name].map(toByte)), shown: hex(cells(s, box.at)).replace(/(20)+$/, '') };
      if (!name) if (found[box.key]) found[box.key].shown = hex(trimmed(cells(s, box.at)));
    }
    await steps(map.endKeys);
    for (let i = 0; i < 4 && await ask(); i++); // eslint-disable-line no-empty
    await steps(map.leaveKeys);
    await pc.still(600);
    const disk = await pc.files();
    const [old, now] = [book, disk].map((list) => list.find(([n]) => n === map.file)[1]);
    if (name) {
      const index = NAMES[id][1];
      const [was, is] = [book, disk].map((list) => list.find(([n]) => n === index)[1]);
      const row = [old, now].map(table);
      const key = Buffer.from(found.name.shown, 'hex');
      assert.equal(row[1].length, row[0].length + 1, id);
      return { ...found.name, file: hex(row[1].at(-1)[map.boxes.find((b) => b.key === NAMES[id][0]).column]).replace(/(20)+$/, ''), index, inTheIndex: is.includes(key) && !was.includes(key) };
    }
    for (const [key, box] of Object.entries(found)) {
      if (id === 'dhpos') {
        // Its table is no dBase file. The new bytes are looked for, and they were not there before.
        const want = Buffer.from(box.shown, 'hex');
        box.file = now.includes(want) && !old.includes(want) ? box.shown : 'not found';
      } else {
        const [before, after] = [old, now].map(table);
        assert.equal(after.length, before.length + 1, id);
        box.file = hex(trimmed(after.find((r) => !before.some((b) => Object.keys(b).every((k) => b[k].equals(r[k]))))[box.column]));
      }
      const same = (list) => list.filter((c) => box.letters[c] === c).join('');
      const big = (list) => list.filter((c) => box.letters[c] === c.toUpperCase()).join('');
      const accents = Object.keys(box.letters).filter((c) => !AZ.includes(c));
      console.log(id, key, '| a-z capitals:', big([...AZ]), '| a-z the same:', same([...AZ]), '| accents capitals:', big(accents), '| the same:', same(accents), '|', box.typed, box.shown, box.file);
    }
    return found;
  } finally { await pc.close(); }
}

const keys = process.argv[2] === 'keys';
const ids = keys ? Object.keys(NAMES) : process.argv.length > 2 ? process.argv.slice(2) : Object.keys(OTHER);
const path = join(root, keys ? 'spikes/eac/keys.json' : 'spikes/eac/boxes.json');
let bad = 0;
let told = {};
try { told = json(path); } catch { /* the first run */ }
for (const id of ids) try {
  if (!keys) told[id] = await one(id);
  else { told[id] = []; for (const name of SIGNS) { told[id].push(await one(id, name)); console.log(id, told[id].at(-1)); } }
} catch (error) { bad++; console.log('STOPPED', id, error.message); }
writeFileSync(path, `${JSON.stringify(told, null, 1)}\n`);
await end();
process.exit(bad ? 1 : 0);
