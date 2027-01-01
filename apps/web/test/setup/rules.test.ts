// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LETTERS, QUESTIONS, RULES } from '../../src/extras/fit/rules';
import { weigh, type Answers, type Finding } from '../../src/extras/fit/verdict';
import { uploadStep, COUNTRIES, type Owner } from '../../src/setup/upload';

const repo = resolve(import.meta.dirname, '../../../..');
const flat = (text: string) => text.replace(/\s+/g, ' ');
const good: Answers = { screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no', letters: 'pt' };
const clean: Finding[] = [{ point: 'files', when: 'opened', values: { what: 'A.DBF' } }, { point: 'system', when: 'dos', values: { what: 'A.EXE' } }, { point: 'memory', when: 'fits', values: { what: 'A.EXE', n: 1, of: 2 } }];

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
    for (const name of Object.values(stops)) expect(RULES.find((r) => `${r.point} ${r.when}` === name), name).toMatchObject({ mark: 'stops' });
  });
  it('a language counts as tested only with a full row of 5 of 5, or a full table of letters', () => {
    const tested: Record<string, string> = { pt: 'Portuguese', de: 'German', nl: 'Dutch' };
    const rows = readFileSync(resolve(repo, 'docs/spikes/w5.md'), 'utf8').split('\n').filter((l) => l.startsWith('|'));
    for (const r of RULES) if (r.point === 'letters' && r.why === 'wTested' && r.when !== 'en') expect(rows.filter((l) => l.startsWith(`| ${tested[r.when]}`) && (l.match(/\| 5 of 5 /g)?.length ?? 0) >= 2), r.when).not.toHaveLength(0);
  });
  it('says "we looked" only from a result, never from the plan', () => { for (const r of RULES) if (r.mark === 'looked') expect(r.from.file, `${r.point} ${r.when}`).not.toMatch(/^docs\/plan/); });

  // Each line of the table alone, in a shop where nothing else is wrong.
  const expected = {
    stops: ['screen pictures', 'key yes', 'pcs several', 'own rent', 'letters rtl', 'letters other', 'system windows', 'memory tooMuch'],
    unknown: ['screen failed', 'screen unsure', 'key unsure', 'pcs unsure', 'own unsure', 'years unsure', 'known lacks', 'files damaged', 'files maybe', 'files cut', 'files noMemo', 'files noTable', 'files other', 'system none', 'system pick', 'system broken'],
    nothing: ['screen letters', 'screen seen', 'key no', 'key seen', 'pcs one', 'own bought', 'own free', 'job add', 'job change', 'years no', 'years yes', 'letters en', 'letters pt', 'letters de', 'letters nl', 'letters stored', 'known same', 'known changed',
      'files opened', 'files twins', 'files ourDamage', 'files some', 'files ourKind', 'keys some', 'keys none', 'keys odd', 'system dos', 'system com', 'system tail', 'system packed', 'error200 seen', 'error200 said', 'memory fits', 'memory more', 'memory above', 'memory said', 'serial seen', 'print seen'],
  };
  it('has each line once, and this test knows them all', () => { expect(RULES.map((r) => `${r.point} ${r.when}`).sort()).toEqual(Object.values(expected).flat().sort()); });
  it.each(RULES.map((r) => [`${r.point} ${r.when}`, r] as const))('%s leads to its answer and is on the sheet', (name, rule) => {
    const { point, when } = rule;
    const asked = point in QUESTIONS && (QUESTIONS[point as keyof typeof QUESTIONS] as readonly string[]).includes(when);
    const answers = asked ? { ...good, [point]: when } : point === 'letters' ? { ...good, letters: Object.entries(LETTERS).find(([, w]) => w === when)![0] as Answers['letters'] } : good;
    const sheet = weigh(answers, asked || point === 'letters' ? clean : [...clean, { point, when }]);
    expect(expected[sheet.verdict]).toContain(name);
    expect(sheet.rows.find((r) => r.point === point)!.lines.map((l) => l.rule)).toContain(rule);
    if (sheet.verdict === 'unknown') expect(sheet.missing).toEqual([point]);
  });
  it('an own word of the person is never called looked at, and only what stops has that mark', () => {
    for (const r of RULES) if (r.point in QUESTIONS || r.point === 'letters') expect(r.mark === 'looked', `${r.point} ${r.when}`).toBe(`${r.point} ${r.when}` === 'screen seen');
    for (const r of RULES) if (r.when === 'unsure') expect(r).toMatchObject({ mark: 'open', wait: true });
    for (const r of RULES) if (r.mark === 'stops') expect(r.wait).toBeUndefined();
  });
});

describe('the answer', () => {
  it('there is none until every question has its answer and a folder is there, but a stop does not wait', () => {
    expect(weigh({})).toMatchObject({ verdict: 'unknown', missing: ['folder', 'screen', 'key', 'pcs', 'own', 'job', 'years', 'letters'] });
    for (const point of Object.keys(good) as (keyof Answers)[]) expect(weigh({ ...good, [point]: undefined }, clean), point).toMatchObject({ verdict: 'unknown', missing: [point] });
    expect(weigh(good)).toMatchObject({ verdict: 'unknown', missing: ['folder'] });
    expect(weigh(good, clean)).toMatchObject({ verdict: 'nothing', missing: [] });
    expect(weigh({ key: 'yes' }).verdict).toBe('stops');
  });
  it('a trace of a key in the files is no answer to the question about the key', () => {
    expect(weigh({ ...good, key: undefined }, [...clean, { point: 'key', when: 'seen', values: { what: 'HASP' } }]).missing).toEqual(['key']);
  });
  it('each topic stands once, with the weaker word, and every line of it is kept', () => {
    const traced: Finding[] = [...clean, { point: 'key', when: 'seen', values: { what: 'HASPDOS.SYS' } }, { point: 'files', when: 'damaged', values: { what: 'B.DBF' } }];
    const screen: Finding[] = [{ point: 'screen', when: 'seen' }, { point: 'key', when: 'seen', values: { what: 'HASP' } }];
    const { rows } = weigh(good, traced, screen);
    expect(new Set(rows.map((r) => r.point)).size).toBe(rows.length);
    const of = (point: string) => { const row = rows.find((r) => r.point === point)!; return [row.mark, ...row.lines.map((l) => l.rule.when)]; };
    expect(of('files')).toEqual(['open', 'damaged', 'opened']);
    expect(of('screen')).toEqual(['said', 'letters', 'seen']);
    expect(of('key')).toEqual(['open', 'seen', 'seen', 'no']);
    expect(weigh(good, clean).rows.find((r) => r.point === 'key')!.mark).toBe('said');
  });
  it('takes letters from a saved screen, unless the person saw pictures', () => {
    const screen: Finding[] = [{ point: 'screen', when: 'seen' }];
    expect(weigh({ ...good, screen: undefined }, clean, screen)).toMatchObject({ verdict: 'nothing' });
    expect(weigh({ ...good, screen: 'pictures' }, clean, screen).verdict).toBe('stops');
  });
  it('a topic that stops it gives the reason and nothing beside it', () => {
    const row = weigh({ ...good, key: 'yes' }, [...clean, { point: 'key', when: 'seen', values: { what: 'HASP' } }]).rows[0]!;
    expect([row.point, ...row.lines.map((l) => l.rule.when)]).toEqual(['key', 'yes']);
  });
  it('puts what decides on top', () => {
    const marks = weigh({ ...good, own: 'rent' }, [...clean, { point: 'serial', when: 'seen' }, { point: 'system', when: 'broken' }]).rows.map((r) => `${r.mark} ${r.point}`);
    expect(marks.slice(0, 3)).toEqual(['stops own', 'open system', 'open serial']);
    expect(marks.at(-1)).toBe('looked memory');
  });
});

describe('the upload', () => {
  const owner: Owner = { maker: 'Sample Software', country: 'BR', zone: 'America/Sao_Paulo', drive: 'C' };
  it('rented_program_upload_stops', () => {
    expect(uploadStep(good, owner, true, weigh(good, clean).verdict)).toEqual([]);
    const rented: Answers = { ...good, own: 'rent' };
    expect(uploadStep(rented, owner, true, weigh(rented, clean).verdict)).toBe('stopped');
    // Also when nothing else is known yet.
    expect(uploadStep({ own: 'rent' }, { maker: '', country: '', zone: '', drive: '' }, false, weigh({ own: 'rent' }).verdict)).toBe('stopped');
  });
  it('asks for each answer that is missing, and a licence that nobody knows is missing', () => {
    expect(uploadStep({}, { maker: ' ', country: '', zone: '', drive: '' }, false, 'unknown')).toEqual(['folder', 'maker', 'own', 'letters', 'country', 'zone', 'drive', 'pcs']);
    expect(uploadStep({ ...good, own: 'unsure' }, owner, true, 'unknown')).toEqual(['own']);
    expect(uploadStep({ ...good, pcs: 'unsure' }, owner, true, 'unknown')).toEqual(['pcs']);
  });
  it('knows each country once, by a name', () => {
    expect(new Set(COUNTRIES).size).toBe(249);
    const name = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
    for (const code of COUNTRIES) expect(name.of(code), code).toBeTruthy();
  });
});
