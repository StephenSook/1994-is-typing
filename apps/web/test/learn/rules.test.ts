// @vitest-environment node
// The real rules, compiled from Rust, asked through the same door as on the page.
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadRules, type Files, type Frame, type Rules } from '../../src/learn/rules';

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

  it('say so when a folder is not there', () => { expect(() => rules.ask('taken', { folder: 'nowhere', value: '1' })).toThrow('nowhere'); });
});

/** One customer is typed, and then the file is read and the screen is shown. */
describe('a record in the file afterwards', () => {
  const table = (rows: string[][]): Uint8Array => {
    const field = (name: string) => [...Array.from({ length: 11 }, (_, i) => name.charCodeAt(i) || 0), 67, 0, 0, 0, 0, 10, ...Array<number>(15).fill(0)];
    return new Uint8Array([3, 95, 1, 1, rows.length, 0, 0, 0, 97, 0, 21, 0, ...Array<number>(20).fill(0), ...field('NAME'), ...field('CODE'), 13, ...rows.flatMap((r) => [32, ...Buffer.from(r.map((v) => v.padEnd(10)).join(''), 'latin1')]), 26]);
  };
  const form = (name: string, code: string): Frame => screen(['Customers', '', '', `Name: ${name}`, '', `Code: ${code}`]);
  const values = { name: 'Marlin', code: '40519' };
  const draft = () => {
    rules.keep('before', 'cp437', [['A.DBF', table([['Pike', '11']])]]);
    rules.keep('after', 'cp437', [['A.DBF', table([['Pike', '11'], ['Marlin', '40519']])]]);
    const at = { name: [3, 6, 10], code: [5, 6, 10] } as const;
    const box = (key: 'name' | 'code') => ({ at: [...at[key]] as [number, number, number], column: key.toUpperCase(), required: true, capitals: false, mask: null, choices: null, date: null, places: null, hint: null });
    const enter = { press: { key: 'Enter' as const } };
    return rules.ask('build', { before: 'before', afters: ['after'], seen: {
      formId: 'a', formName: 'A', programId: 'a', language: 'en', table: 'cp437', tableProof: 'person', keyboard: 'us', evidenceId: 'e', provenLetters: 'Marlin0123456789', startKeys: [], pathKeys: [enter],
      names: (['name', 'code'] as const).map((key) => ({ key, label: key, oldLabel: key, at: [...at[key]] as [number, number, number] })), boxes: [box('name'), box('code')], endKeys: [enter], leaveKeys: [], afterSaveAnswers: [],
      title: { row: 0, col: 0, text: 'Customers' }, screenPrint: '0'.repeat(64), maskedCells: [], file: 'A.DBF', keyColumn: 'NAME', openRow: { by: 'key', keys: [enter] }, dangerKeys: [] } }).map;
  };
  const found = (rows: string[][]) => { const map = draft(); rules.keep('now', 'cp437', [['A.DBF', table(rows)]]); return rules.ask('found', { map, before: 'before', after: 'now', typed: values }); };
  it('is found when the same bytes stand in every box', () => expect(found([['Pike', '11'], ['Marlin', '40519']])).toBeNull());
  it.each([['another letter', 'marlin'], ['an accent', 'Marl\u008bn']])('is not found with %s', (_, name) => expect(found([['Pike', '11'], [name, '40519']])).toContain('other bytes than the typed ones'));
  it('is not found when no record came, or an old one changed', () => {
    for (const rows of [[['Pike', '11']], [['Perch', '11'], ['Marlin', '40519']]]) expect(found(rows)).toContain('exactly one more record');
  });
  it('is shown only when every value stands in its box', () => {
    const shown = (frame: Frame) => rules.ask('shown', { frame, table: 'cp437', map: draft(), values })?.[1] ?? null;
    expect([shown(form('Marlin', '40519')), shown(form('Marlin', '11')), shown(form('', ''))]).toEqual([values, null, null]);
  });
});
