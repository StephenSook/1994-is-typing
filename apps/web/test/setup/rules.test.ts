// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOCTOR, LETTERS, QUESTIONS, RULES, type Point } from '../../src/extras/fit/rules';
import { weigh, type Answers, type Finding, type Verdict } from '../../src/extras/fit/verdict';
import { uploadStep, COUNTRIES, type Owner } from '../../src/setup/upload';

const repo = resolve(import.meta.dirname, '../../../..');
const flat = (text: string) => text.replace(/\s+/g, ' ');
const good: Answers = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no', letters: 'pt' };
const clean: Finding[] = [{ point: 'files', when: 'dbase', values: { n: 1, of: 1 } }, { point: 'system', when: 'dos', values: { what: 'A.EXE' } }, { point: 'memory', when: 'fits', values: { what: 'A.EXE', n: 1, of: 2 } }];

describe('the table', () => {
  it.each(RULES.map((r) => [`${r.point} ${r.when}`, r] as const))('%s stands on words that are in its file', (_, { from }) => {
    expect(existsSync(resolve(repo, from.file)), from.file).toBe(true);
    expect(from.says.length).toBeGreaterThan(10);
    expect(flat(readFileSync(resolve(repo, from.file), 'utf8'))).toContain(from.says);
  });

  // That a sentence is in its file does not prove that our line follows from it. So the two that can be worked out are worked out.
  it('each thing on the plan\'s list "Will not work if" stops the answer, and no thing on it is missing here', () => {
    const line = /"Will not work if" in plain lines: ([^.]+)\./.exec(readFileSync(resolve(repo, 'docs/plan/TASKS.md'), 'utf8'))![1]!;
    const stops: Record<string, string> = {
      'pictures instead of text': 'screen pictures', 'a hardware key': 'key yes', 'several PCs that write to the same files': 'pcs several', 'a program you only rent': 'own rent', 'letters we have not proven': 'letters other',
    };
    expect(line.split(', ')).toEqual(Object.keys(stops));
    for (const name of Object.values(stops)) expect(RULES.find((r) => `${r.point} ${r.when}` === name), name).toMatchObject({ mark: 'notFound', stop: true });
  });
  it('a language counts as tested only with a full row of 5 of 5, or a full table of letters', () => {
    const tested: Record<string, string> = { pt: 'Portuguese', de: 'German', nl: 'Dutch' };
    const rows = readFileSync(resolve(repo, 'docs/spikes/w5.md'), 'utf8').split('\n').filter((l) => l.startsWith('|'));
    for (const r of RULES) if (r.point === 'letters' && r.mark === 'works' && r.when !== 'en') expect(rows.filter((l) => l.startsWith(`| ${tested[r.when]}`) && (l.match(/\| 5 of 5 /g)?.length ?? 0) >= 2), r.when).not.toHaveLength(0);
  });
  it('says "works" only from a result, never from the plan', () => { for (const r of RULES) if (r.mark === 'works') expect(r.from.file, `${r.point} ${r.when}`).not.toMatch(/^docs\/plan/); });

  // Each line of the table alone, in a shop where everything else is good.
  const expected: Record<string, 'works' | 'limits' | 'unknown' | 'leave'> = {
    'screen letters': 'works', 'screen pictures': 'leave', 'screen failed': 'unknown', 'screen unsure': 'limits', 'key no': 'works', 'key yes': 'leave', 'key unsure': 'limits', 'key seen': 'limits',
    'pcs one': 'works', 'pcs several': 'leave', 'pcs unsure': 'limits', 'own bought': 'works', 'own free': 'works', 'own rent': 'leave', 'own unsure': 'limits',
    'job add': 'works', 'job change': 'limits', 'years no': 'works', 'years yes': 'limits', 'years unsure': 'limits',
    'letters en': 'works', 'letters pt': 'works', 'letters de': 'works', 'letters nl': 'works', 'letters stored': 'limits', 'letters rtl': 'unknown', 'letters other': 'leave',
    'files dbase': 'works', 'files some': 'limits', 'files damaged': 'unknown', 'files cut': 'unknown', 'files unchecked': 'limits', 'files apart': 'limits', 'files other': 'unknown', 'files unread': 'unknown', 'keys some': 'works', 'keys none': 'limits', 'keys odd': 'limits',
    'system dos': 'works', 'system windows': 'leave', 'system none': 'unknown', 'system pick': 'unknown', 'system com': 'unknown', 'system tail': 'limits', 'system broken': 'unknown', 'system packed': 'limits', 'error200 seen': 'limits', 'error200 said': 'limits',
    'memory fits': 'works', 'memory more': 'limits', 'memory tooMuch': 'leave', 'memory above': 'limits', 'memory said': 'limits', 'serial seen': 'limits', 'print seen': 'limits',
  };
  it('has each line once, and this test knows them all', () => {
    expect(RULES.map((r) => `${r.point} ${r.when}`).sort()).toEqual(Object.keys(expected).sort());
  });
  it.each(RULES.map((r) => [`${r.point} ${r.when}`, r] as const))('%s leads to its answer and is on the sheet', (name, rule) => {
    const { point, when } = rule;
    const asked = point in QUESTIONS && (QUESTIONS[point as keyof typeof QUESTIONS] as readonly string[]).includes(when);
    const answers = asked ? { ...good, [point]: when } : point === 'letters' ? { ...good, letters: Object.entries(LETTERS).find(([, w]) => w === when)![0] as Answers['letters'] } : good;
    const found = asked || point === 'letters' ? clean : [...clean.filter((f) => f.point !== point || ['unchecked', 'apart', 'tail'].includes(when)), { point, when, values: point === 'files' && when !== 'other' ? { n: 1, of: 2 } : undefined }];
    const sheet = weigh(answers, name === 'files unread' ? undefined : found);
    // Without a folder the doctor has nothing to say.
    expect(sheet.verdict).toBe(expected[name]);
    expect([...sheet.points, ...sheet.doctor].map((r) => r.rule)).toContain(rule);
  });
  it('never calls a point good that was not tried', () => {
    for (const r of RULES) if (r.when === 'unsure' || r.when === 'unread') expect(r.mark).toBe('notTried');
    for (const r of RULES) if (r.stop) expect(r.mark).toBe('notFound');
  });
});

describe('the answer', () => {
  it('waits for every question, but a stop does not wait', () => {
    expect(weigh({})).toMatchObject({ verdict: 'open', open: 7 });
    for (const point of Object.keys(good) as (keyof Answers)[]) expect(weigh({ ...good, [point]: undefined }, clean), point).toMatchObject({ verdict: 'open', open: 1 });
    expect(weigh({ key: 'yes' })).toMatchObject({ verdict: 'leave', open: 6 });
  });
  it('says no kind of yes without the folder, and names what is missing', () => { expect(weigh(good)).toMatchObject({ verdict: 'unknown', missing: ['folder'] }); });
  it('says no kind of yes without a whole program and one file of the book that was read', () => {
    const but = (point: Point, ...more: Finding[]) => weigh(good, [...clean.filter((f) => f.point !== point), ...more]);
    expect(but('system')).toMatchObject({ verdict: 'unknown', missing: ['system'] });
    expect(but('system', { point: 'system', when: 'none' })).toMatchObject({ verdict: 'unknown', missing: ['system'] });
    expect(but('files', { point: 'files', when: 'other' })).toMatchObject({ verdict: 'unknown', missing: ['files'] });
    expect(but('files', { point: 'files', when: 'some', values: { n: 0, of: 1, what: 'A.DBF' } })).toMatchObject({ verdict: 'unknown', missing: ['files'] });
    // It is not missing. It is there and has to be put right, and its line says so.
    for (const when of ['damaged', 'cut']) expect(but('files', { point: 'files', when, values: { n: 0, of: 1, what: 'A.DBF' } }), when).toMatchObject({ verdict: 'unknown', missing: [] });
    expect(weigh(good, [{ point: 'files', when: 'other' }, { point: 'system', when: 'none' }]).missing.toSorted()).toEqual(['files', 'system']);
    expect(weigh(good, [...clean, { point: 'system', when: 'broken', values: { what: 'B.EXE' } }]).verdict).toBe('unknown');
  });
  it('the real program that we ran gets its yes, and a reason against it still wins', () => {
    expect(weigh(good, clean)).toMatchObject({ verdict: 'works', missing: [] });
    expect(weigh({ ...good, own: 'rent' }).verdict).toBe('leave');
  });
  it('keeps what the folder says apart from what the screen says, and drops each with its source', () => {
    const [file, seen]: Finding[][] = [[...clean, { point: 'key', when: 'seen', values: { what: 'HASPDOS.SYS' } }], [{ point: 'screen', when: 'letters' }, { point: 'key', when: 'seen', values: { what: 'HASP' } }]];
    const names = (s: ReturnType<typeof weigh>) => s.doctor.filter((r) => r.rule.point === 'key').map((r) => [r.source, r.values?.what]);
    expect(names(weigh(good, file, seen))).toEqual([['folder', 'HASPDOS.SYS'], ['screen', 'HASP']]);
    expect(names(weigh(good, undefined, seen))).toEqual([['screen', 'HASP']]);
    expect(names(weigh(good, file))).toEqual([['folder', 'HASPDOS.SYS']]);
  });
  it('takes letters from a saved screen, unless the person saw pictures', () => {
    const screen: Finding[] = [{ point: 'screen', when: 'letters' }, { point: 'keys', when: 'some', values: { what: 'F1' } }];
    expect(weigh({ ...good, screen: undefined }, clean, screen).verdict).toBe('works');
    expect(weigh({ ...good, screen: 'pictures' }, clean, screen).verdict).toBe('leave');
  });
  it('says a trace of a key against a no, and drops it after a yes', () => {
    const traced: Finding[] = [...clean, { point: 'key', when: 'seen', values: { what: 'HASP (A.EXE)' } }];
    expect(weigh(good, traced).verdict).toBe('limits');
    const yes = weigh({ ...good, key: 'yes' }, traced);
    expect(yes.doctor.map((r) => r.rule.point)).not.toContain('key');
    expect(yes.notSeen).not.toContain('key');
  });
  it('puts the line that decides on top', () => {
    expect(weigh({ ...good, own: 'rent', job: 'change' }, clean).points.slice(0, 3).map((r) => r.rule.mark)).toEqual(['notFound', 'partly', 'yourWord']);
  });
  it('does not call a licence good that only the owner has read', () => {
    for (const own of ['bought', 'free'] as const) {
      const { points, verdict } = weigh({ ...good, own }, clean);
      expect(points.find((r) => r.rule.point === 'own')!.rule.mark).toBe('yourWord');
      const marks = points.map((r) => r.rule.mark);
      expect(marks.lastIndexOf('yourWord')).toBeLessThan(marks.indexOf('works'));
      expect(verdict).toBe('works');
    }
  });
  it('shows damaged tables and tables of another kind as two lines', () => {
    const both: Finding[] = ['damaged', 'some'].map((when) => ({ point: 'files', when, values: { n: 1, of: 3, what: 'A.DBF' } }));
    expect(weigh(good, [...clean.filter((f) => f.point !== 'files'), ...both]).points.filter((r) => r.rule.point === 'files')).toHaveLength(2);
  });
  it('says nothing about files and troubles before the person says which program it is', () => {
    const sheet = weigh(good, [{ point: 'system', when: 'pick', values: { n: 2 } }]);
    expect(sheet).toMatchObject({ verdict: 'unknown', missing: ['system'], notSeen: [] });
    expect(sheet.points.map((r) => r.rule.point)).not.toContain('files');
    for (const when of ['none', 'broken']) expect(weigh(good, [...clean.filter((f) => f.point !== 'system'), { point: 'system', when }]).notSeen, when).toEqual([]);
  });
  it('names each trouble it did not see', () => { expect(weigh(good, clean).notSeen).toEqual(DOCTOR.filter((p: Point) => p !== 'system' && p !== 'memory')); });
});

describe('the upload', () => {
  const owner: Owner = { maker: 'Sample Software', country: 'BR', zone: 'America/Sao_Paulo', drive: 'C' };
  const at = (verdict: Verdict, open = 0) => ({ verdict, open });
  it('rented_program_upload_stops', () => {
    expect(uploadStep(good, owner, true, weigh(good, clean))).toEqual({ state: 'ready' });
    const rented: Answers = { ...good, own: 'rent' };
    expect(uploadStep(rented, owner, true, weigh(rented, clean))).toEqual({ state: 'stopped' });
    // Also when nothing else is known yet, and also if the table one day thinks better of it.
    expect(uploadStep({ own: 'rent' }, { maker: '', country: '', zone: '', drive: '' }, false, at('open', 6))).toEqual({ state: 'stopped' });
    expect(uploadStep(rented, owner, true, at('works'))).toEqual({ state: 'stopped' });
  });
  it('asks for each thing that is missing, and a licence that nobody knows is missing', () => {
    expect(uploadStep({}, { maker: ' ', country: '', zone: '', drive: '' }, false, at('open', 7))).toEqual({ state: 'missing', missing: ['folder', 'maker', 'own', 'letters', 'country', 'zone', 'drive', 'pcs'] });
    expect(uploadStep({ ...good, own: 'unsure' }, owner, true, at('limits'))).toEqual({ state: 'missing', missing: ['own'] });
    expect(uploadStep({ ...good, pcs: 'unsure' }, owner, true, at('limits'))).toEqual({ state: 'missing', missing: ['pcs'] });
  });
  it('stops for a program that should be left alone', () => { expect(uploadStep({ ...good, key: 'yes' }, owner, true, at('leave'))).toEqual({ state: 'stopped' }); });
  it('is ready only when the answer is final and nothing is being read', () => {
    expect(uploadStep({ ...good, years: undefined }, owner, true, at('open', 1))).toEqual({ state: 'open', n: 1 });
    expect(uploadStep(good, owner, true, at('unknown'))).toEqual({ state: 'unknown' });
    expect(uploadStep(good, owner, true, at('works'), true)).toEqual({ state: 'reading' });
    for (const verdict of ['works', 'limits'] as const) expect(uploadStep(good, owner, true, at(verdict))).toEqual({ state: 'ready' });
  });
  it('knows each country once, by a name', () => {
    expect(new Set(COUNTRIES).size).toBe(249);
    const name = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
    for (const code of COUNTRIES) expect(name.of(code), code).toBeTruthy();
  });
});
