// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DOCTOR, LETTERS, QUESTIONS, RULES, type Point } from '../../src/extras/fit/rules';
import { weigh, type Answers, type Finding } from '../../src/extras/fit/verdict';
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

  // Each line of the table alone, in a shop where everything else is good.
  const expected: Record<string, 'works' | 'limits' | 'leave'> = {
    'screen letters': 'works', 'screen pictures': 'leave', 'screen unsure': 'limits', 'key no': 'works', 'key yes': 'leave', 'key unsure': 'limits', 'key seen': 'limits',
    'pcs one': 'works', 'pcs several': 'leave', 'pcs unsure': 'limits', 'own bought': 'works', 'own free': 'works', 'own rent': 'leave', 'own unsure': 'limits',
    'job add': 'works', 'job change': 'limits', 'years no': 'works', 'years yes': 'limits', 'years unsure': 'limits',
    'letters en': 'works', 'letters pt': 'works', 'letters de': 'works', 'letters nl': 'works', 'letters stored': 'limits', 'letters rtl': 'limits', 'letters other': 'limits',
    'files dbase': 'works', 'files some': 'limits', 'files damaged': 'limits', 'files other': 'limits', 'files unread': 'limits', 'keys some': 'works', 'keys none': 'limits',
    'system dos': 'works', 'system windows': 'leave', 'system none': 'limits', 'system packed': 'limits', 'error200 seen': 'limits', 'error200 said': 'limits',
    'memory fits': 'works', 'memory more': 'limits', 'memory tooMuch': 'leave', 'memory above': 'limits', 'memory said': 'limits', 'serial seen': 'limits', 'print seen': 'limits',
  };
  it('has each line once, and this test knows them all', () => {
    expect(RULES.map((r) => `${r.point} ${r.when}`).sort()).toEqual(Object.keys(expected).sort());
  });
  it.each(RULES.map((r) => [`${r.point} ${r.when}`, r] as const))('%s leads to its answer and is on the sheet', (name, rule) => {
    const { point, when } = rule;
    const asked = point in QUESTIONS && (QUESTIONS[point as keyof typeof QUESTIONS] as readonly string[]).includes(when);
    const answers = asked ? { ...good, [point]: when } : point === 'letters' ? { ...good, letters: Object.entries(LETTERS).find(([, w]) => w === when)![0] as Answers['letters'] } : good;
    const found = asked || point === 'letters' ? clean : [...clean.filter((f) => f.point !== point), { point, when }];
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
  it('is never "works" without the folder', () => { expect(weigh(good).verdict).toBe('limits'); });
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
    expect(weigh({ ...good, own: 'rent', job: 'change' }, clean).points.slice(0, 3).map((r) => r.rule.mark)).toEqual(['notFound', 'partly', 'works']);
  });
  it('does not call a licence good that only the owner has read', () => {
    for (const own of ['bought', 'free'] as const) {
      const { points, verdict } = weigh({ ...good, own }, clean);
      expect(points.find((r) => r.rule.point === 'own')!.rule.mark).toBe('yourWord');
      expect(points[0]!.rule.point).toBe('own');
      expect(verdict).toBe('works');
    }
  });
  it('shows damaged tables and tables of another kind as two lines', () => {
    const both: Finding[] = ['damaged', 'some'].map((when) => ({ point: 'files', when, values: { n: 1, of: 3, what: 'A.DBF' } }));
    expect(weigh(good, [...clean.filter((f) => f.point !== 'files'), ...both]).points.filter((r) => r.rule.point === 'files')).toHaveLength(2);
  });
  it('names each trouble it did not see', () => { expect(weigh(good, clean).notSeen).toEqual(DOCTOR.filter((p: Point) => p !== 'system' && p !== 'memory')); });
});

describe('the upload', () => {
  const owner: Owner = { maker: 'Sample Software', country: 'BR', zone: 'America/Sao_Paulo', drive: 'C' };
  it('rented_program_upload_stops', () => {
    expect(uploadStep(good, owner, true, weigh(good, clean).verdict)).toEqual({ state: 'ready' });
    const rented: Answers = { ...good, own: 'rent' };
    expect(uploadStep(rented, owner, true, weigh(rented, clean).verdict)).toEqual({ state: 'stopped' });
    // Also when nothing else is known yet, and also if the table one day thinks better of it.
    expect(uploadStep({ own: 'rent' }, { maker: '', country: '', zone: '', drive: '' }, false, 'open')).toEqual({ state: 'stopped' });
    expect(uploadStep(rented, owner, true, 'works')).toEqual({ state: 'stopped' });
  });
  it('asks for each thing that is missing, and a licence that nobody knows is missing', () => {
    expect(uploadStep({}, { maker: ' ', country: '', zone: '', drive: '' }, false, 'open')).toEqual({ state: 'missing', missing: ['folder', 'maker', 'own', 'letters', 'country', 'zone', 'drive', 'pcs'] });
    expect(uploadStep({ ...good, own: 'unsure' }, owner, true, 'limits')).toEqual({ state: 'missing', missing: ['own'] });
    expect(uploadStep({ ...good, pcs: 'unsure' }, owner, true, 'limits')).toEqual({ state: 'missing', missing: ['pcs'] });
  });
  it('stops for a program that should be left alone', () => { expect(uploadStep({ ...good, key: 'yes' }, owner, true, 'leave')).toEqual({ state: 'stopped' }); });
  it('knows each country once, by a name', () => {
    expect(new Set(COUNTRIES).size).toBe(249);
    const name = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
    for (const code of COUNTRIES) expect(name.of(code), code).toBeTruthy();
  });
});
