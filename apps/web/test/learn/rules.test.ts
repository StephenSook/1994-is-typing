// @vitest-environment node
// The real rules, compiled from Rust, asked through the same door as on the page.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadRules, type Files, type Frame, type Rules, type Try } from '../../src/learn/rules';

const web = resolve(import.meta.dirname, '../..');
const book: Files = readdirSync(resolve(web, '../../programs/sccv/book')).filter((n) => n.endsWith('.DBF')).map((n) => [n, new Uint8Array(readFileSync(resolve(web, '../../programs/sccv/book', n)))]);
const FILE = 'CVBCLIEN.DBF';
let rules: Rules;

/** The customer file with one more record: a copy of the last one with other words in some columns. */
function withRecord(words: Record<string, string>): Files {
  const old = book.find(([n]) => n === FILE)![1];
  const head = new DataView(old.buffer, old.byteOffset);
  const [rows, start, len] = [head.getUint32(4, true), head.getUint16(8, true), head.getUint16(10, true)];
  const record = old.slice(start + (rows - 1) * len, start + rows * len);
  let at = 1;
  for (let f = 32; old[f] !== 0x0d; f += 32) {
    const name = String.fromCharCode(...old.slice(f, f + 11)).replace(/\0.*$/s, '');
    const size = old[f + 16]!;
    if (words[name] !== undefined) for (let i = 0; i < size; i++) record[at + i] = words[name].padEnd(size).charCodeAt(i);
    at += size;
  }
  const next = new Uint8Array([...old.slice(0, start + rows * len), ...record, 0x1a]);
  new DataView(next.buffer).setUint32(4, rows + 1, true);
  return book.map(([n, b]) => [n, n === FILE ? next : b]);
}
function screen(lines: string[]): Frame {
  const text = Array.from({ length: 25 }, (_, i) => (lines[i] ?? '').padEnd(80)).join('');
  return { rows: 25, cursor: [lines.length - 1, lines.at(-1)!.length], cells: Buffer.from(text, 'latin1').toString('hex'), colours: '07'.repeat(2000) };
}

beforeAll(async () => {
  const wasm = new Uint8Array(gunzipSync(readFileSync(resolve(web, 'src/learn/rules/watch_bg.wasm.pack'))));
  rules = await loadRules(wasm);
  const same = { CODCLI: '   51', NOMCLI: 'SAMPLE OLIVE 65', CIDCLI: 'OLIVE SAMPLETON' };
  rules.keep('book', 'cp860', book);
  rules.keep('one', 'cp860', withRecord(same));
  rules.keep('two', 'cp860', withRecord(same));
  rules.keep('name', 'cp860', withRecord({ ...same, NOMCLI: 'SAMPLE CEDAR 81' }));
});

describe('the rules in the browser', () => {
  it('find the new record, and the column that a changed word stands in', () => {
    const landed = rules.ask('record', { before: 'book', after: 'one', typed: { name: 'SAMPLE OLIVE 65' } })!;
    expect(landed).toMatchObject({ file: FILE, oldRowsSame: true, found: { name: ['NOMCLI'] } });
    const { byBox, noise } = rules.ask('causes', { file: FILE, row: landed.row, one: 'one', two: 'two', changed: [['name', 'name', landed.row]] });
    expect([byBox, noise]).toEqual([{ name: ['NOMCLI'] }, []]);
    expect(rules.ask('prove', { boxes: [{ key: 'name', alone: byBox.name!, held: ['NOMCLI'] }] })).toEqual([['NOMCLI', 'changed']]);
  });

  it('do not take a column for proven when two changed', () => {
    expect(rules.ask('prove', { boxes: [{ key: 'name', alone: ['NOMCLI', 'CIDCLI'], held: [] }] })[0]![0]).toBeNull();
  });

  it('let no letter and no key in without a proof or a yes', () => {
    for (const line of ['Excluir este registro (S/N)?', 'Nome: ', '']) {
      const q = { frame: screen(['', '', line]), table: 'cp860' };
      expect(rules.ask('may', { ...q, press: { typed: 'S' } }), line).toMatchObject({ kind: 'unknown' });
      expect(rules.ask('may', { ...q, press: { command: 'S' } }), line).toMatchObject({ kind: 'allow' });
      expect(rules.ask('may', { ...q, press: { key: 'Left' } }), line).toBeNull();
    }
  });

  it('publish only when every kind of test ran and passed', () => {
    const row = (part: Try['part'], n: number): Try[] => Array.from({ length: n }, (_, i) => ({ part, values: { name: `${part} ${i}` }, map: 'm', state: part === 'bad' ? 'notSaved' : 'saved', openedAgain: part !== 'bad', fate: part === 'bad' ? 'refused' : null }));
    const tries = [...row('test', 5), ...row('bad', 1), ...row('unseen', 5)];
    const out = (all: Try[], earlier: Record<string, string>[] = [{ name: 'the walk' }]) => rules.ask('publish', { tries: all, earlier }).published;
    expect(out(tries)).toBe(true);
    expect(out(tries.map((t, i) => ({ ...t, openedAgain: i !== 3 && t.openedAgain })))).toBe(false);
    expect(out(tries, [{ name: 'unseen 2' }]), 'a record that any copy typed before').toBe(false);
    expect(out(tries, []), 'nobody said what was typed before').toBe(false);
    // The wrong value is information and no gate.
    expect(out(tries.filter((t) => t.part !== 'bad'))).toBe(true);
    for (const part of ['test', 'unseen']) expect(out(tries.filter((t) => t.part !== part)), part).toBe(false);
  });

  it('say so when a folder is not there', () => { expect(() => rules.ask('taken', { folder: 'nowhere', value: '1' })).toThrow('nowhere'); });
});
