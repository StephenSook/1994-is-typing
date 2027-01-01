// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LETTERS, QUESTIONS, RULES, type Mark } from '../../src/extras/fit/rules';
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
  const stops = ['screen pictures', 'screen error', 'key yes', 'pcs several', 'own rent', 'job change', 'letters rtl', 'letters other', 'system windows', 'memory tooMuch'];
  it('only these lines stop a program, and every other one leads to the one other answer', () => {
    expect(RULES.filter((r) => r.mark === 'stops').map((r) => `${r.point} ${r.when}`).sort()).toEqual(stops.toSorted());
    expect(new Set(RULES.map((r) => `${r.point} ${r.when}`)).size).toBe(RULES.length);
  });
  it.each(RULES.map((r) => [`${r.point} ${r.when}`, r] as const))('%s leads to its answer and is on the sheet', (name, rule) => {
    const { point, when } = rule;
    const asked = point in QUESTIONS && (QUESTIONS[point as keyof typeof QUESTIONS] as readonly string[]).includes(when);
    const answers = asked ? { ...good, [point]: when } : point === 'letters' ? { ...good, letters: Object.entries(LETTERS).find(([, w]) => w === when)![0] as Answers['letters'] } : good;
    const sheet = weigh(answers, asked || point === 'letters' ? clean : [...clean, { point, when }]);
    expect(sheet.verdict).toBe(stops.includes(name) ? 'stops' : 'onlyTry');
    expect(sheet.rows[rule.mark].find((r) => r.point === point)!.lines.map((l) => l.rule)).toContain(rule);
  });
  it('the own word of a person stands under what they answered, and never under what we saw', () => {
    for (const r of RULES) if (r.mark === 'said') expect(r.point in QUESTIONS || r.point === 'letters', `${r.point} ${r.when}`).toBe(true);
    for (const r of RULES) if (r.when === 'unsure') expect(r.mark).toBe('said');
  });
});

describe('the answer', () => {
  it('is the same for an empty page, a folder that was read and every answer given, and a stop does not wait', () => {
    for (const sheet of [weigh({}), weigh({}, []), weigh(good), weigh(good, clean)]) expect(sheet.verdict).toBe('onlyTry');
    expect(weigh({ key: 'yes' }).verdict).toBe('stops');
  });
  it('tells which answers are missing', () => {
    expect(weigh({}).missing).toEqual(['folder', 'screen', 'key', 'pcs', 'own', 'job', 'years', 'letters']);
    for (const point of Object.keys(good) as (keyof Answers)[]) expect(weigh({ ...good, [point]: undefined }, clean).missing, point).toEqual([point]);
    expect(weigh(good, clean).missing).toEqual([]);
  });
  it('a trace of a key in the files is no answer to the question about the key', () => {
    expect(weigh({ ...good, key: undefined }, [...clean, { point: 'key', when: 'seen', values: { what: 'HASP' } }]).missing).toEqual(['key']);
  });
  it('each topic stands once in each part, and every line is kept', () => {
    const traced: Finding[] = [...clean, { point: 'key', when: 'seen', values: { what: 'HASPDOS.SYS' } }, { point: 'files', when: 'damaged', values: { what: 'B.DBF' } }];
    const { rows } = weigh(good, traced, [{ point: 'screen', when: 'seen' }, { point: 'key', when: 'seen', values: { what: 'HASP' } }]);
    const of = (part: Mark) => rows[part].map((r) => [r.point, ...r.lines.map((l) => l.rule.when)]);
    expect(of('looked')).toEqual([['system', 'dos'], ['files', 'opened'], ['screen', 'seen'], ['memory', 'fits']]);
    expect(of('open')).toEqual([['files', 'damaged'], ['key', 'seen', 'seen']]);
    expect(of('said')).toHaveLength(7);
    expect(of('stops')).toEqual([]);
  });
  it('a saved screen is no answer of the person, who may have seen pictures', () => {
    const screen: Finding[] = [{ point: 'screen', when: 'seen' }];
    expect(weigh({ ...good, screen: undefined }, clean, screen).missing).toEqual(['screen']);
    expect(weigh({ ...good, screen: undefined }, clean, [{ point: 'screen', when: 'failed' }]).missing).toEqual(['screen']);
    expect(weigh({ ...good, screen: 'pictures' }, clean, screen).verdict).toBe('stops');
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
    expect(uploadStep({}, { maker: ' ', country: '', zone: '', drive: '' }, false, 'onlyTry')).toEqual(['folder', 'maker', 'own', 'letters', 'country', 'zone', 'drive', 'pcs']);
    expect(uploadStep({ ...good, own: 'unsure' }, owner, true, 'onlyTry')).toEqual(['own']);
    expect(uploadStep({ ...good, pcs: 'unsure' }, owner, true, 'onlyTry')).toEqual(['pcs']);
  });
  it('knows each country once, by a name', () => {
    expect(new Set(COUNTRIES).size).toBe(249);
    const name = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' });
    for (const code of COUNTRIES) expect(name.of(code), code).toBeTruthy();
  });
});
