import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { SERIES } from '../../apps/web/src/extras/versus/cards.ts';
import { fileOf, VERSION, WHAT, type Run, type Side } from '../../apps/web/src/extras/versus/run.ts';
import { middle, personTable, readRuns } from './person.ts';

const side = (seconds: number, more: Partial<Side> = {}): Side => ({ seconds, until: seconds + 1, keys: 80, taps: 0, help: 0, stopped: false, helped: false, away: false, right: true, check: 'accepted', there: true, differs: [], ...more });
const run = (n: number, hand?: Side, form?: Side, more: Partial<Run> = {}): Run => ({ id: `run-${n}`, day: '2027-01-03', ...SERIES[n]!, touch: false, knew: true, left: [], ...(hand && { hand }), ...(form && { form }), ...more });
const file = (...runs: Run[]) => ({ name: 'a.json', text: new TextDecoder().decode(fileOf(runs)) });
const row = (table: string, start: string) => table.split('\n').find((l) => l.startsWith(`| ${start}`));
const gone = { until: undefined, right: false, there: false, check: 'refused: 0 new customers, not 1' };

it('the middle of an even list is between its two', () => { expect([middle([3, 1, 2]), middle([4, 1, 2, 3]), middle([5])]).toEqual([2, 2.5, 5]); });

const runs = [
  run(0, side(60), side(20)), run(1, side(40, { help: 2 }), side(30)),
  run(2, side(90, { right: false, check: 'refused: field_differs', differs: [{ key: 'name', asked: 'SAMPLE', found: 'SAMPEL' }] }), side(25)),
  run(3, side(12, { ...gone, stopped: true }), side(10)), run(4, undefined, undefined, { left: ['hand'] }),
];
it('every run is in the table, also the bad ones, and a stopped time is in no middle', () => {
  const table = personTable(runs);
  expect(row(table, 'Seconds of the person')).toBe('| Seconds of the person | 60.0 (40.0 to 90.0) | 22.5 (10.0 to 30.0) |');
  expect(row(table, 'Runs that')).toBe('| Runs that came to an end | 3 of 5 | 4 of 5 |');
  expect(row(table, 'Right in the file')).toBe('| Right in the file | 2 of 5 | 4 of 5 |');
  expect(table.split('\n').filter((l) => /^\| \d/.test(l))).toHaveLength(5);
  expect(row(table, '3 |')).toContain('By hand: name is "SAMPEL" and not "SAMPLE"');
  expect(row(table, '4 |')).toContain('stopped');
  expect(row(table, '5 |')).toMatch(/left in the middle.*not begun/);
  expect(row(table, 'Times help')).toBe('| Times help was needed | 0 (0 to 2) | 0 (0 to 0) |');
  expect(table).toContain('before the first card? Yes.');
  expect(table).toContain('15 cards were not done');
  expect(table).toContain('One person typed here, on 2027-01-03');
});
it('an entry that is not in the file has no time of being there', () => {
  const table = personTable([run(0, side(60), side(20, gone)), run(1, side(40), side(30))]);
  expect(row(table, 'Seconds until')).toBe('| Seconds until it was in the file | 51.0 (41.0 to 61.0) | 31.0 (31.0 to 31.0) |');
  expect(row(table, '1 |')).toContain('20.0, not in the file, 80');
});
it('a run with a hidden page is counted and listed, and its times are in no middle', () => {
  const table = personTable([run(0, side(600, { away: true }), side(20)), run(1, side(40), side(30))]);
  expect(row(table, 'Runs that')).toBe('| Runs that came to an end | 2 of 2 | 2 of 2 |');
  expect(row(table, 'Of these, with')).toBe('| Of these, with a hidden page | 1 | 0 |');
  expect(row(table, 'Seconds of the person')).toBe('| Seconds of the person | 40.0 (40.0 to 40.0) | 25.0 (20.0 to 30.0) |');
  expect(row(table, '1 |')).toContain('By hand: the page was hidden for a while');
});
it('has only the rules while there is no run, and the short card of a visitor is none', () => {
  expect(personTable([])).toContain('there is no result');
  expect(personTable([])).toContain('mixed by a fixed number, 1994');
  expect(personTable([{ ...run(0, side(1), side(1)), card: 0 }])).toContain('there is no result');
});
it('the page in docs/results is the one that this script makes', () => {
  const at = (name: string) => new URL(`../../docs/results/${name}`, import.meta.url);
  const kept = existsSync(at('by-hand.json')) ? readRuns([{ name: 'by-hand.json', text: readFileSync(at('by-hand.json'), 'utf8') }]) : [];
  expect(readFileSync(at('by-hand.md'), 'utf8')).toBe(personTable(kept));
});
it('a later file of the same series adds sides and runs, and takes no side away', () => {
  const first = file(runs[0]!, run(1, runs[1]!.hand, undefined, { left: ['form'] }));
  const later = file(runs[0]!, runs[1]!);
  expect(readRuns([first, later])).toEqual([runs[0], runs[1]]);
  expect(readRuns([later, first])).toEqual([runs[0], runs[1]]);
  // Each file has one side.
  expect(readRuns([file(run(1, runs[1]!.hand, undefined, { left: ['form'] })), file(run(1, undefined, runs[1]!.form, { left: ['hand'] }))])).toEqual([runs[1]]);
});
it('a card is there once, whatever its run is called', () => {
  expect(() => readRuns([file(runs[0]!, { ...runs[0]!, id: 'another' })])).toThrow('a.json: card 13 is there twice');
  expect(() => readRuns([file(runs[0]!), file({ ...runs[0]!, id: 'another' })])).toThrow('not the same');
  expect(() => readRuns([file(runs[0]!), file(run(0, side(1), side(20)))])).toThrow('not the same');
});
it('a file that is not ours stops everything, and its name is said', () => {
  expect(() => readRuns([{ name: 'x.json', text: '{}' }])).toThrow('x.json is no file of');
  expect(() => readRuns([{ name: 'x.json', text: '{' }])).toThrow('x.json cannot be read');
  expect(() => readRuns([{ name: 'x.json', text: JSON.stringify({ what: WHAT, version: VERSION - 1, runs: [] }) }])).toThrow('no file of');
});
it.each<[string, object]>([
  ['half a key', { keys: 1.5 }], ['a number below nothing', { seconds: -1 }], ['a count that is no number', { taps: '3' }], ['in the file before the person was done', { until: 0.5 }],
  ['stopped, and a time in the file', { stopped: true }], ['a time in the file without a record', { ...gone, until: 3 }], ['refused, and right', { check: 'refused: field_differs' }],
  ['accepted, and wrong', { right: false }], ['right, with a box that differs', { differs: [{ key: 'name', asked: 'A', found: 'B' }] }], ['something that we do not write', { wrong: 90 }],
  ['a box that is not there', { right: false, check: 'refused: field_differs', differs: [{ key: 'nose', asked: 'A', found: 'B' }] }],
])('a side with %s stops everything', (_, change) => {
  expect(() => readRuns([file(run(0, side(1)))])).not.toThrow();
  expect(() => readRuns([file(run(0, { ...side(1), ...change }))])).toThrow('a.json: a run is not as it must be');
});
it.each<[string, object]>([
  ['no answer about before', { knew: undefined }], ['a card that is not in the list', { card: 21 }], ['the card of a visitor', { card: 0 }], ['another side first', { first: SERIES[0]!.first === 'hand' ? 'form' : 'hand' }],
  ['a day that does not exist', { day: '2027-02-31' }], ['a side that is done and left', { left: ['hand'] }], ['something more', { note: 'x' }],
])('a run with %s stops everything', (_, change) => { expect(() => readRuns([file({ ...run(0, side(1)), ...change })])).toThrow('a.json: a run is not as it must be'); });
