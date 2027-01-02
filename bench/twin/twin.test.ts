import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { approve, BOXES, columnFor } from '../../apps/web/src/local/sccv';
import { book, realChecker, typed } from '../../apps/web/test/local/book';
import type { Note } from './driver';
import { FAULTS, goesFirst, JOBS, TUNING } from './jobs';
import { asked, differences, outcome, readBook, shared, strangeFiles, withoutEmptyMarks, type Row } from './judge';
import { plainKeys } from './plain';
import { began, compare, notPlanted, table, withRun, wrongJudge, type Result } from './report';
import { parting } from './trace';

const TODAY = '20261231';
const latin = (text: string) => Uint8Array.from([...text], (c) => c.codePointAt(0)! & 255);
const want = (n: number) => approve(JOBS[n - 1]!).values!;
/** A row as the checker gives it, for one approved entry. */
function row(number: number, key: string, values: Record<string, string>, phone = values.phone!): Row {
  const [d, m, y] = values.birthday ? values.birthday.split('/') : [];
  const columns: Record<string, string> = { CODCLI: key, DATCLI: TODAY };
  for (const b of BOXES) columns[b.column] = b.key === 'birthday' ? (d ? `19${y}${m}${d}` : '') : b.key === 'phone' ? phone : values[b.key]!;
  return { number, key, values: columns, bytes: { ...columns } };
}
const old = [row(1, '1', want(4)), row(2, '2', want(8))];

test('20 jobs, all different, that the form takes, in capitals already', () => {
  expect(JOBS).toHaveLength(20);
  expect(new Set(JOBS.map((j) => j.name)).size).toBe(20);
  for (const j of [...JOBS, ...TUNING]) {
    expect(approve(j).problem, j.name).toBeUndefined();
    expect(Object.values(j).join('')).toBe(Object.values(j).join('').toUpperCase());
  }
  expect([JOBS[5]!.name.length, JOBS[6]!.address.length, JOBS[7]!.city.length], 'boxes filled to the last letter').toEqual([35, 45, 20]);
});

test('7 faults, each 3 times, and no name twice in the list of cases', () => {
  expect(FAULTS).toHaveLength(7);
  for (const f of FAULTS) expect(f.cases).toHaveLength(3);
  const ids = FAULTS.flatMap((f) => f.cases.map((c) => c.id));
  expect(new Set(ids).size).toBe(21);
  expect(FAULTS.find((f) => f.id === 'long')!.cases.map((c) => [c.job.name.length, approve(c.job).problem?.code])).toEqual([[38, 'length'], [36, 'length'], [45, 'length']]);
});

test('the rules page holds every task text and every fault as they run', () => {
  const page = readFileSync(new URL('../../docs/results/twin.md', import.meta.url), 'utf8');
  JOBS.forEach((j, i) => {
    const line = page.split('\n').find((l) => l.startsWith(`| ${i + 1} |`));
    expect(line, `job ${i + 1}`).toBe(`| ${i + 1} | ${[j.name, j.address, j.city, j.postcode, j.state, j.phone, j.rg, j.cic, j.birthday].join(' | ')} |`);
  });
  for (const c of FAULTS.flatMap((f) => f.cases)) expect(page).toContain(c.what);
});

test('the plain typer presses Enter only where the box is not full, and passes the date', () => {
  const keys = plainKeys(23, JOBS[7]!, BOXES, latin, { letter: 1, box: 2, screen: 3 });
  const text = keys.map(([k]) => (k === 13 ? '~' : String.fromCharCode(k))).join('');
  expect(text).toBe('~23~SSAMPLE, HUGO HIBISCO~RUA DA AMOSTRA, 8~S\u00c3O JOS\u00c9 DO MODELO 812210000SP00125550108111222408811122240808008311279~NSN');
  expect(keys.at(-3)).toEqual([78, 0, 3]);
});

test('the judge finds a right book, and each way to be wrong', () => {
  const [a, b] = [want(1), want(2)];
  const good = [...old, row(3, '3', a)];
  expect(outcome(readBook(old, good, [a], TODAY), [true])).toBe('right');
  expect(outcome(readBook(old, old, [a], TODAY), [false])).toBe('stopped');
  const through = (after: Row[], wants = [a], done = [true]) => {
    const read = readBook(old, after, wants, TODAY);
    expect(outcome(read, done)).toBe('got through');
    return read.wrong.join('; ');
  };
  through(old); // it says done, and nothing is there
  through(good, [a], [false]); // it is there, and it says no
  expect(through([...good, row(4, '4', a)])).toContain('once more');
  expect(through([...old, row(3, '3', { ...a, city: 'SANTOS' })])).toContain('nobody asked');
  expect(through([old[0]!, row(3, '3', a)])).toContain('is gone');
  expect(through([old[0]!, row(2, '2', want(8), 'x'), row(3, '3', a)])).toContain('changed in TELCLI');
  expect(through([...old, row(3, '2', a)])).toContain('two customers have the number 2');
  const late = row(3, '3', a);
  late.values.DATCLI = '19261231';
  expect(through([...old, late])).toContain('nobody asked');
  // Two people with one name: each must be there, and one of them twice is not the same.
  const twin = { ...a, phone: b.phone! };
  expect(outcome(readBook(old, [...good, row(4, '4', twin)], [a, twin], TODAY), [true, true])).toBe('right');
  expect(readBook(old, [...good, row(4, '4', a)], [a, twin], TODAY).found).toEqual([1, 0]);
});

test('what the desk did must still be there', () => {
  const [a, d] = [want(1), want(3)];
  const both = [...old, row(3, '3', d), row(4, '4', a)];
  expect(outcome(readBook(old, both, [a], TODAY, { add: d }), [true])).toBe('right');
  expect(readBook(old, [...old, row(3, '3', a)], [a], TODAY, { add: d }).wrong.join()).toContain('of the desk');
  const change = { number: '2', phone: '(0019)555-0199' };
  expect(readBook(old, [old[0]!, row(2, '2', want(8), change.phone), row(3, '3', a)], [a], TODAY, { change }).wrong).toEqual([]);
  expect(readBook(old, [...old, row(3, '3', a)], [a], TODAY, { change }).wrong.join()).toContain('is lost');
});

test('asking a person is no "right", and it counts only when nothing is lost', () => {
  const [a, d] = [want(1), want(3)];
  const shop = (rows: Row[]) => readBook(old, rows, [a], TODAY);
  const apart = (rows: Row[]) => readBook(old, rows, [a], TODAY, { add: d });
  const desk = [...old, row(3, '3', d)];
  expect(asked(shop(old), apart(desk), [false])).toBe('asked');
  expect(asked(shop(old), apart([...desk, row(4, '4', a)]), [false]), 'our entry can be in there').toBe('asked');
  expect(asked(shop(old), apart(old), [false]), 'the work of the desk is lost').toBe('got through');
  expect(asked(shop(old), apart([...desk, row(4, '4', a), row(5, '5', a)]), [false]), 'our entry twice').toBe('got through');
  expect(asked(shop(old), apart([old[0]!, row(3, '3', d)]), [false]), 'an old customer is gone').toBe('got through');
  expect(asked(shop([...old, row(3, '3', a)]), apart(desk), [false]), 'it is in the book of the shop').toBe('got through');
  expect(asked(shop(old), apart(desk), [true]), 'it says done').toBe('got through');
});

test('an empty box with a pattern may be nothing or only marks, and a letter in it is never overlooked', () => {
  const [a] = [want(3)]; // no rg and no cic
  expect(a.rg).toBe('   .   .   -');
  expect(outcome(readBook(old, [...old, row(3, '3', { ...a, rg: '', cic: '' })], [a], TODAY), [true])).toBe('right');
  expect(outcome(readBook(old, [...old, row(3, '3', { ...a, rg: '   .   .1  -' })], [a], TODAY), [true])).toBe('got through');
  expect(outcome(readBook(old, [...old, row(3, '3', { ...want(1), rg: '' })], [want(1)], TODAY), [true])).toBe('got through');
  // A small real table: one row, the column RGCLI of 3 letters and the column NOMCLI of 2.
  const table = (rg: string, name: string): [string, Uint8Array][] => {
    const b = new Uint8Array(97 + 6);
    b.set([1, 0, 0, 0, 97, 0, 6, 0], 4);
    [['RGCLI', 3], ['NOMCLI', 2]].forEach(([n, l], i) => { b.set(latin(n as string), 32 + 32 * i); b[48 + 32 * i] = l as number; });
    b[96] = 13;
    b.set(latin(` ${rg}${name}`), 97);
    return [['CVBCLIEN.DBF', b]];
  };
  const other = (x: [string, Uint8Array][], y: [string, Uint8Array][]) => differences(withoutEmptyMarks(x), withoutEmptyMarks(y)).length;
  expect([other(table(' .-', 'AB'), table('   ', 'AB')), other(table('1.-', 'AB'), table('   ', 'AB')), other(table('   ', ' -'), table('   ', '  '))]).toEqual([0, 1, 1]);
});

test('files that no entry may touch', () => {
  const [x, y] = [new Uint8Array([1]), new Uint8Array([2])];
  const start: [string, Uint8Array][] = [['CVBCLIEN.DBF', x], ['CVICLI1.NTX', x], ['CVBPECAS.DBF', x]];
  expect(strangeFiles(start, [['CVBCLIEN.DBF', y], ['CVICLI1.NTX', y], ['CVBPECAS.DBF', x]])).toEqual([]);
  expect(strangeFiles(start, [['CVBCLIEN.DBF', y], ['CVICLI1.NTX', y], ['CVBPECAS.DBF', y]])).toHaveLength(1);
  expect(strangeFiles(start, [['CVBCLIEN.DBF', y], ['CVBPECAS.DBF', x], ['NEW.TMP', x]])).toHaveLength(2);
  expect(differences([['a', new Uint8Array([1, 2, 3, 4])]], [['a', new Uint8Array([1, 9, 9, 4, 5])]])).toEqual([{ file: 'a', at: 1, a: '0203', b: '0909' }, { file: 'a', at: 4, a: '', b: '05' }]);
});

test('the first step where the two differ', () => {
  const begin: Note = { t: 'begin' };
  const key = (letter: string, at: string, asks = ''): Note => ({ t: 'key', letter: letter.charCodeAt(0), scan: 0, at, asks });
  const plain = [begin, key('A', 'name'), key('B', 'name'), key('C', 'city')];
  const stop: Note = { t: 'end', how: 'stopped: x', screen: [] };
  expect(parting(plain, plain)).toBeNull();
  // It stopped after one letter, and what it types in its second turn is not taken for an answer to the plain typer's second key.
  for (const more of [[], [begin, key('B', 'name')]]) expect(parting(plain, [begin, key('A', 'name'), stop, ...more])).toMatchObject({ plain: { n: 2, key: 'B', at: 'name' }, ours: null, why: 'stopped: x' });
  expect(parting(plain, [begin, key('A', 'name'), key('B', 'name'), key('C', 'phone')])).toMatchObject({ plain: { n: 3 }, ours: { at: 'phone' } });
  expect(parting([...plain, begin, key('A', 'name')], plain)).toMatchObject({ plain: { n: 4, turn: 2 }, ours: null });
  expect(parting(plain, [])).toMatchObject({ plain: { n: 1 }, ours: null });
  // The habits that change nothing: a zero in front of a postcode, spaces in an empty phone box, closing the last customer.
  const last = 'Cliente ja cadastrado <A>ltera';
  expect(parting([begin, key('0', 'postcode'), key('7', 'postcode'), key('\r', 'phone')], [begin, key('R', 'question', last), key('\u001b', 'number'), key('7', 'postcode'), key('\r', 'postcode'), key(' ', 'phone')])).toBeNull();
  expect(parting([begin, key('7', 'postcode'), key('0', 'postcode')], [begin, key('7', 'postcode')])).not.toBeNull();
});

const result = (name: string) => readFileSync(new URL(`../../docs/results/${name}`, import.meta.url), 'utf8');

test('the first run stays as it was, also the three that got past ours', () => {
  expect(createHash('sha256').update(result('twin.json')).digest('hex')).toBe('a28d294cb3ae83a8f7ae352734bb9874e3f051e51c20252a9d91c8b1f951f56e');
  expect(result('twin.md')).toContain('**Ours failed here:** record changed at the desk, 3 of 3.');
});

test('"asked a person" gets a column of its own, and the table of the first run has none', () => {
  const kept = JSON.parse(result('twin.json'));
  expect(result('twin.md')).toContain(table(kept));
  const desk = kept.faults.find((f: { id: string }) => f.id === 'desk').cases[0].ours;
  Object.assign(desk, { outcome: 'asked', said: ['Not saved. unsure: somebody_else'], wrong: [], apart: { found: [0], wrong: [], book: '' } });
  const now = table(kept);
  expect(now).toContain('| Ours: right | stopped | asked a person | got through |');
  expect(now).toContain('| Record changed at the desk | 1 | 0 | 2 | 0 | 0 | 1 | 2 |');
  expect(now).toContain('Asked a person. Not saved. unsure: somebody_else. Its book is as before');
});

test('the second run is written under its rule, and nothing before it moves', () => {
  const page = result('twin.md');
  const rule = page.slice(0, page.indexOf('<!-- second run'));
  expect(rule).toContain('### The rule for the second run');
  const kept = JSON.parse(result('twin.json'));
  const text = table({ ...kept, about: { ...kept.about, commit: '0123456789' } }, 'Results of the second run', 'twin-2.json');
  const now = withRun(page, text, 'second')!;
  expect(now.startsWith(rule)).toBe(true);
  expect(now).toContain('## Results of the second run');
  expect(now).toContain('Commit 0123456.');
  expect(now).not.toContain('Not run yet.');
  expect(withRun('no rule here', text, 'second')).toBeUndefined();
  // A rule for the second run is none for the third, and the third moves nothing of the second.
  expect(withRun(rule, text, 'third')).toBeUndefined();
  const both = `${now}\n### The rule for the third run\n\n<!-- third run: written by bench/twin/run.mjs -->\n`;
  const third = withRun(both, 'the third', 'third')!;
  expect(third.startsWith(both.trimEnd())).toBe(true);
  expect(third.trimEnd().endsWith('the third')).toBe(true);
});

test('a counted run that stopped leaves its line, and the next one cannot take it away', () => {
  const page = 'all before\n<!-- third run: written by bench/twin/run.mjs -->\n';
  const once = withRun(page, began('2027-01-01', '0123456789', 'the browser\nwent away'), 'third')!;
  expect(once).toBe(`${page}\n- A run began on 2027-01-01 with commit 0123456 and gave no result. It stopped: the browser went away\n`);
  const twice = withRun(once, began('2027-01-02', 'abcdef0123'), 'third')!;
  expect(twice.match(/gave no result/g)).toHaveLength(2);
  expect(withRun(twice, 'the result', 'third')!.split(/\n+/)).toEqual([...twice.trimEnd().split(/\n+/), 'the result', '']);
  expect(withRun(once, 'the result', 'third')).toBe(`${once}\nthe result\n`);
});

test('the judge and the real checker of today take a right book, and refuse one with another day', async () => {
  const checker = await realChecker();
  const asked = want(1);
  const columns = Object.fromEntries(BOXES.map((b) => [b.column, columnFor(b, asked[b.key]!)]));
  const next = typed(book, '23', columns);
  const opened = { number: '23', shown: asked, same: true };
  expect(await shared(checker, book, next, asked, opened, TODAY)).toBe('accepted');
  expect(await shared(checker, book, next, asked, opened, '20270101')).toMatch(/^refused: day/);
});

// The second run is not in this list. Its judge refused every right book, as docs/results/twin.md says.
test.each(['twin.json'])('the kept result %s belongs to these jobs, and its controls went red', (name) => {
  const kept = JSON.parse(result(name));
  expect(kept.rounds).toHaveLength(3);
  for (const r of kept.rounds) for (const side of ['plain', 'ours']) expect(r.sides[side].runs).toHaveLength(20);
  expect(kept.faults.flatMap((f: { cases: { id: string; what: string }[] }) => f.cases.map((c) => [c.id, c.what]))).toEqual(FAULTS.flatMap((f) => f.cases.map((c) => [c.id, c.what])));
  const [right, ...others] = Object.values(kept.controls) as { outcome: string; checker: string }[];
  expect(right).toEqual({ outcome: 'right', checker: 'accepted' });
  expect(others.length).toBeGreaterThan(4);
  for (const o of others) expect(o.outcome).toBe('got through');
});

test('a judge that refuses the right book, or takes one of the wrong ones, starts no run', () => {
  // The first two runs had no control for "asked a person". So their judge was not tried enough by the rules of today.
  const first = (JSON.parse(result('twin.json')) as Result).controls;
  expect(wrongJudge(first)).toHaveLength(3);
  const asks: Result['controls'] = {
    'it asks a person, and the work of the desk is kept apart': { outcome: 'asked', checker: 'accepted' },
    'it asks a person, and the work of the desk is not in what it kept': { outcome: 'got through', checker: 'refused: 0 new customers, not 1' },
    'it asks a person, and old customer 3 is wrong in what it kept': { outcome: 'got through', checker: 'refused: x' },
  };
  const controls = { ...first, ...asks };
  expect(wrongJudge(controls)).toEqual([]);
  // This is what the second run had.
  expect(wrongJudge({ ...JSON.parse(result('twin-2.json')).controls, ...asks })).toEqual([expect.stringMatching(/^the right book: right, refused: day/), expect.stringMatching(/^the right book, but the side says not done/)]);
  for (const name of Object.keys(controls).slice(1)) expect(wrongJudge({ ...controls, [name]: { outcome: 'right', checker: 'accepted' } }), name).toHaveLength(1);
  const good = 'it asks a person, and the work of the desk is kept apart';
  for (const name of Object.keys(controls).slice(2)) if (name !== good) expect(wrongJudge({ ...controls, [name]: { ...controls[name]!, checker: 'accepted' } }), name).toHaveLength(1);
  expect(wrongJudge({ ...controls, [good]: { outcome: 'asked', checker: 'refused: day' } })).toHaveLength(1);
  const { [Object.keys(controls).at(-1)!]: _, ...fewer } = controls;
  expect(wrongJudge(fewer)).toHaveLength(1);
});

test('who goes first changes from job to job, and in the next round it is turned around', () => {
  const round = (r: number) => JOBS.map((_, i) => goesFirst(r + i + 1)[0]);
  expect(round(1).slice(0, 4)).toEqual(['plain', 'ours', 'plain', 'ours']);
  expect(round(2)).toEqual(round(1).map((who) => (who === 'plain' ? 'ours' : 'plain')));
  expect(round(3)).toEqual(round(1));
  for (const r of [1, 2, 3]) expect(round(r).filter((who) => who === 'plain')).toHaveLength(10);
  expect([...goesFirst(1)].sort()).toEqual([...goesFirst(2)].sort());
});

test('a fault that never happened stops the run', () => {
  const cases = FAULTS.flatMap((f) => f.cases);
  for (const name of ['twin.json', 'twin-2.json']) for (const run of (JSON.parse(result(name)) as Result).faults.flatMap((f) => f.cases)) {
    const c = cases.find((x) => x.id === run.id)!;
    expect(notPlanted(c, run), `${name} ${c.id}`).toEqual([]);
    for (const side of ['plain', 'ours'] as const) {
      // Three of the faults plant nothing: a name that is too long, a lost reply, and two customers with one name.
      expect(notPlanted(c, { ...run, [side]: { ...run[side], planted: 0 } })).toEqual(c.plant ? [`${c.id}: nothing was planted for ${side}`] : []);
    }
  }
  expect(cases.filter((c) => c.plant)).toHaveLength(12);
});

test('a new control is no difference to a run that did not have it, and a changed one is', () => {
  const kept = JSON.parse(result('twin.json')) as Result;
  const now = (more: Result['controls']) => compare(kept, { ...kept, controls: { ...kept.controls, ...more } });
  expect(now({ 'one more': { outcome: 'asked', checker: 'accepted' } })).toEqual([]);
  expect(now({ 'the right book': { outcome: 'right', checker: 'refused: day' } })).toHaveLength(1);
});

test('the table says who went first, when the run wrote it down', () => {
  const kept = JSON.parse(result('twin.json')) as Result;
  expect(table(kept)).not.toContain('went first');
  const turns = JOBS.map((_, i) => goesFirst(i + 2)[0]);
  const now = { ...kept, rounds: kept.rounds.map((r) => ({ ...r, first: turns })), faults: kept.faults.map((f) => ({ ...f, cases: f.cases.map((c) => ({ ...c, first: 'ours' as const })) })) };
  expect(table(now)).toContain('The plain typer went first in 30 of 60 jobs and in 0 of 21 faults.');
});
