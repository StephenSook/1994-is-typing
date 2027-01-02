import { expect, it } from 'vitest';
import { SERIES } from '../../apps/web/src/extras/versus/cards.ts';
import { fileOf, type Run, type Side } from '../../apps/web/src/extras/versus/run.ts';
import { middle, personTable, readRuns } from './person.ts';

const side = (seconds: number, more: Partial<Side> = {}): Side => ({ seconds, until: seconds, keys: 80, taps: 0, wrong: 0, stopped: false, helped: false, away: false, right: true, check: 'accepted', there: true, differs: [], ...more });
const run = (n: number, hand?: Side, form?: Side): Run => ({ id: `run-${n}`, day: '2027-01-03', card: SERIES[n]!.card, first: SERIES[n]!.first, touch: false, ...(hand && { hand }), ...(form && { form }) });
const file = (...runs: Run[]) => ({ name: 'a.json', text: new TextDecoder().decode(fileOf(runs)) });
const row = (table: string, start: string) => table.split('\n').find((l) => l.startsWith(`| ${start}`));

it('the middle of an even list is between its two', () => { expect([middle([3, 1, 2]), middle([4, 1, 2, 3]), middle([5])]).toEqual([2, 2.5, 5]); });

const runs = [
  run(0, side(60), side(20)), run(1, side(40, { wrong: 3 }), side(30)),
  run(2, side(90, { right: false, check: 'refused: field_differs', differs: [{ key: 'name', asked: 'SAMPLE', found: 'SAMPEL' }] }), side(25)),
  run(3, side(12, { stopped: true, right: false, there: false, check: 'refused: 0 new customers, not 1' }), side(10)), run(4),
];
it('every run is in the table, also the bad ones, and a stopped time is in no middle', () => {
  const table = personTable(runs);
  expect(row(table, 'Seconds of the person')).toBe('| Seconds of the person | 60.0 (40.0 to 90.0) | 22.5 (10.0 to 30.0) |');
  expect(row(table, 'Runs that')).toBe('| Runs that came to an end | 3 of 5 | 4 of 5 |');
  expect(row(table, 'Right in the file')).toBe('| Right in the file | 2 of 5 | 4 of 5 |');
  expect(row(table, 'Wrong keys')).toContain('0 (0 to 3)');
  expect(table.split('\n').filter((l) => /^\| \d/.test(l))).toHaveLength(5);
  expect(row(table, '3 |')).toContain('By hand: name is "SAMPEL" and not "SAMPLE"');
  expect(row(table, '4 |')).toContain('stopped');
  expect(row(table, '5 |')).toMatch(/not finished.*not finished/);
  expect(table).toContain('15 cards were not done');
  expect(table).toContain('One person typed here, on 2027-01-03');
});
it('says nothing while there is no run, and the short card of a visitor is none', () => {
  expect(personTable([])).toContain('says nothing');
  expect(personTable([{ ...run(0, side(1), side(1)), card: 0 }])).toContain('says nothing');
});
it('a later file of the same series adds runs and loses none', () => {
  const first = file(runs[0]!, { ...run(1) });
  const later = file(runs[0]!, runs[1]!);
  expect(readRuns([first, later])).toEqual([runs[0], runs[1]]);
  expect(readRuns([later, first])).toEqual([runs[0], runs[1]]);
});
it('a file that is not ours, a changed run and a broken number stop everything', () => {
  expect(() => readRuns([{ name: 'x', text: '{}' }])).toThrow('no file of');
  expect(() => readRuns([file(runs[0]!), file(run(0, side(1), side(20)))])).toThrow('not the same');
  expect(() => readRuns([file(run(0, side(-1), side(2)))])).toThrow('as it must be');
});
