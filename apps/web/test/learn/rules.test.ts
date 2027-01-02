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
    const row = (part: Try['part'], n: number): Try[] => Array.from({ length: n }, (_, i) => ({ part, values: { name: `${part} ${i}` }, map: 'm', state: 'saved', openedAgain: true, lookedUp: true, older: i === 0, readBack: { name: `${part} ${i}` } }));
    const tries = [...row('test', 5), ...row('unseen', 5)];
    const out = (all: Try[], earlier: Record<string, string>[] = [{ name: 'the walk' }]) => rules.ask('publish', { tries: all, earlier }).published;
    expect(out(tries)).toBe(true);
    expect(out(tries.map((t, i) => ({ ...t, openedAgain: i !== 3 && t.openedAgain })))).toBe(false);
    expect(out(tries.map((t) => ({ ...t, lookedUp: false }))), 'red before: ten records that came without being looked up').toBe(false);
    expect(out(tries.map((t) => ({ ...t, older: false }))), 'red before: each one was the newest record').toBe(false);
    expect(out(tries.map((t) => (t.part === 'unseen' ? { ...t, readBack: { name: 'N' } } : t))), 'red before: the new ones all showed the same').toBe(false);
    expect(out(tries.map((t) => ({ ...t, readBack: {} }))), 'no value came back from a record').toBe(false);
    expect(out(tries, [{ name: 'unseen 2' }]), 'a record that any copy typed before').toBe(false);
    expect(out(tries, []), 'nobody said what was typed before').toBe(false);
    for (const part of ['test', 'unseen']) expect(out(tries.filter((t) => t.part !== part)), part).toBe(false);
  });

  it('say so when a folder is not there', () => { expect(() => rules.ask('taken', { folder: 'nowhere', value: '1' })).toThrow('nowhere'); });
});

/** One customer is saved, and a new start looks it up by the name. The two cases of a review: both were learned with 5 of 5 and 5 of 5. */
describe('a record that the program shows again', () => {
  const table = (rows: string[][]): Uint8Array => {
    const field = (name: string) => [...Array.from({ length: 11 }, (_, i) => name.charCodeAt(i) || 0), 67, 0, 0, 0, 0, 10, ...Array<number>(15).fill(0)];
    return new Uint8Array([3, 95, 1, 1, rows.length, 0, 0, 0, 97, 0, 21, 0, ...Array<number>(20).fill(0), ...field('NAME'), ...field('CODE'), 13, ...rows.flatMap((r) => [32, ...Buffer.from(r.map((v) => v.padEnd(10)).join(''))]), 26]);
  };
  const form = (name: string, code: string, cursor: [number, number] = [0, 0]): Frame => ({ ...screen(['Customers', '', '', `Name: ${name}`, '', `Code: ${code}`]), cursor });
  const values = { name: 'Marlin', code: '40519' };
  const proof = (stood: string, now: 'after' | 'before') => {
    rules.keep('before', 'cp437', [['A.DBF', table([['Pike', '11']])]]);
    rules.keep('after', 'cp437', [['A.DBF', table([['Pike', '11'], ['Marlin', '40519']])]]);
    const at = { name: [3, 6, 10], code: [5, 6, 10] } as const;
    const box = (key: 'name' | 'code') => ({ at: [...at[key]] as [number, number, number], column: key.toUpperCase(), required: true, capitals: false, mask: null, choices: null, date: null, places: null, hint: null });
    const enter = { press: { key: 'Enter' as const } };
    const { map } = rules.ask('build', { before: 'before', afters: ['after'], seen: {
      formId: 'a', formName: 'A', programId: 'a', language: 'en', table: 'cp437', tableProof: 'person', keyboard: 'us', evidenceId: 'e', provenLetters: 'Marlin0123456789', startKeys: [], pathKeys: [enter],
      names: (['name', 'code'] as const).map((key) => ({ key, label: key, oldLabel: key, at: [...at[key]] as [number, number, number] })), boxes: [box('name'), box('code')], endKeys: [enter], leaveKeys: [], afterSaveAnswers: [],
      title: { row: 0, col: 0, text: 'Customers' }, screenPrint: '0'.repeat(64), maskedCells: [], file: 'A.DBF', keyColumn: 'NAME', openRow: { by: 'key', keys: [enter] }, dangerKeys: [] } });
    const steps = [...'Marlin'].map((typed, i) => ({ on: form('Marlin'.slice(0, i), stood, [3, 6 + i]), press: { typed }, from: 'name' }));
    const run = { steps: [...steps, { on: form('Marlin', stood, [3, 12]), press: { key: 'Enter' } }], last: form('Marlin', '40519') };
    return rules.ask('proof', { map, before: 'before', after: 'after', asked: values, run: { steps: [], last: null }, again: [run, form('', ''), now] });
  };
  it('counts when a value came that did not stand there', () => expect(proof('11', 'after')).toMatchObject({ openedAgain: true, lookedUp: true, older: false, readBack: { code: '40519' } }));
  it('does not count when the value stood there before the search', () => expect(proof('40519', 'after')).toMatchObject({ openedAgain: false, readBack: {} }));
  it('does not count when the new start undid the save', () => expect(proof('11', 'before')).toMatchObject({ state: 'notSaved', openedAgain: false, readBack: {} }));
});
