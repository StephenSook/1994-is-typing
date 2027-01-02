// The table people read, and the comparison with the kept result. Both are made from the runs and nothing else.
import type { Case } from './jobs';
import type { Outcome } from './judge';
import type { Parting, Step } from './trace';

/** How many programs wanted the processor in the last minute, before and after a run, and how many processors there are. */
export interface Load { before: number; after: number; cores: number }
interface Run { job: number; outcome: Outcome; book: string; tries: number; wrong: string[] }
interface Side { runs: Run[]; ms: number; openedAtTheEnd: { customers: number; same: number; bookUntouched: boolean } }
interface Half { outcome: Outcome; said: string[]; wrong: string[]; found: number[]; book: string; planted: number; tries: number; how: string[]; apart?: { found: number[]; wrong: string[]; book: string } }
/** `first`: who typed first. The first two runs have none: there the plain typer always did. */
interface CaseRun { id: string; what: string; first?: 'plain' | 'ours'; load: Load; plain: Half; ours: Half; parting: Parting | null }
export interface Result {
  about: { browser: string; computer: string; ranOn: string; commit?: string; rounds: number; pace: { letter: number; box: number; screen: number } };
  controls: Record<string, { outcome: Outcome; checker: string }>;
  rounds: { first?: string[]; load: Load; sides: { plain: Side; ours: Side }; between: { pieces: number; other: number }[] }[];
  faults: { id: string; name: string; cases: CaseRun[] }[];
}

const RIGHT = 'the right book';
/** The books that the judge is tried with before a run. The first one is right, and ASKS is a good question to a person. In the second the side is wrong about a right book, so there the checker has nothing to refuse. */
const WRONG = {
  'the right book, but the side says not done': 'accepted', 'the old book, and the side says done': 'refused', 'one letter of the new customer is wrong': 'refused',
  'one letter of old customer 3 is wrong': 'refused', 'one byte of the parts file is wrong': 'refused',
  'it asks a person, and the work of the desk is not in what it kept': 'refused', 'it asks a person, and old customer 3 is wrong in what it kept': 'refused',
} as const;
const ASKS = 'it asks a person, and the work of the desk is kept apart';
/** What the judge says wrongly of them. Nothing when it can be used. A book that it was not tried with counts as wrong too. */
export function wrongJudge(controls: Result['controls']): string[] {
  const is = (name: string, outcome: Outcome, checker: string) => controls[name]?.outcome === outcome && controls[name].checker.startsWith(checker);
  return [...(is(RIGHT, 'right', 'accepted') ? [] : [RIGHT]), ...(is(ASKS, 'asked', 'accepted') ? [] : [ASKS]), ...Object.entries(WRONG).filter(([name, checker]) => !is(name, 'got through', checker)).map(([name]) => name)]
    .map((name) => `${name}: ${controls[name]?.outcome ?? 'not tried'}, ${controls[name]?.checker ?? ''}`);
}

const SIDES = ['plain', 'ours'] as const;
/** A fault that never happened shows nothing, so a run with one is no run. Each side writes down how often it was planted. */
export const notPlanted = (c: Case, run: Record<'plain' | 'ours', { planted: number }>): string[] =>
  (c.plant ? SIDES : []).filter((side) => !run[side].planted).map((side) => `${c.id}: nothing was planted for ${side}`);

const count = <T>(list: readonly T[], test: (x: T) => boolean) => list.filter(test).length;
const step = (s: Step | null) => (s ? `presses ${s.key} ${s.at === 'question' ? `at the question "${s.asks}"` : s.at === 'elsewhere' ? 'outside every box' : s.at === 'menu' ? 'in the menu' : `in the box ${s.at}`}` : 'presses nothing more');
const cell = (text: string) => text.replaceAll('|', '/');

function happened(h: Half): string {
  const wrong = [...new Set(h.wrong)];
  if (h.outcome === 'right') return h.tries < 2 ? 'Right' : h.how.some((x) => x.startsWith('stopped') && !x.includes('power')) ? 'Right. It stopped, and its second try went in' : 'Right. Typed again from the top';
  if (h.outcome === 'stopped') return `Stopped. ${h.said.at(-1)}`;
  if (h.outcome === 'asked') return `Asked a person. ${h.said.at(-1)}. Its book is as before, and what the old computer held is kept apart${h.apart?.found.includes(1) ? ', our entry in it too' : ''}`;
  if (!wrong.length) return h.found.includes(0) ? 'Got through: it says done, and the entry is not in the book' : 'Got through: the entry is in the book, and it says not done';
  return `Got through: ${wrong.slice(0, 2).join('; ')}${wrong.length > 2 ? `; and ${wrong.length - 2} more` : ''}`;
}

export function table(r: Result, title = 'Results', file = 'twin.json'): string {
  const out: string[] = [];
  const row = (...cells: (string | number)[]) => { out.push(`| ${cells.map((c) => cell(String(c))).join(' | ')} |`); };
  const head = (...cells: string[]) => { row(...cells); out.push(`|${cells.map(() => '---').join('|')}|`); };
  const cases = r.faults.flatMap((f) => f.cases);
  const lost = r.faults.filter((f) => f.cases.some((c) => c.ours.outcome === 'got through'));
  const loads = [...r.rounds, ...cases].flatMap(({ load }) => [load.before, load.after]);

  out.push(`## ${title}`, '', `Ran on ${r.about.ranOn}, ${r.about.browser}, ${r.about.computer}.${r.about.commit ? ` Commit ${r.about.commit.slice(0, 7)}.` : ''} No person typed.`, '');
  out.push(`Load of the computer over all runs: ${Math.min(...loads).toFixed(1)} to ${Math.max(...loads).toFixed(1)} programs waiting or running, on ${r.rounds[0]!.load.cores} cores. Each run's own load is in ${file}.`, '');
  const turns = [...r.rounds.flatMap((x) => x.first ?? []), ...cases.flatMap((c) => c.first ?? [])];
  const jobs = r.rounds.reduce((n, x) => n + (x.first?.length ?? 0), 0);
  if (turns.length) out.push(`The plain typer went first in ${count(turns.slice(0, jobs), (x) => x === 'plain')} of ${jobs} jobs and in ${count(turns.slice(jobs), (x) => x === 'plain')} of ${turns.length - jobs} faults.`, '');
  out.push(lost.length ? `**Ours failed here:** ${lost.map((f) => `${f.name.toLowerCase()}, ${count(f.cases, (c) => c.ours.outcome === 'got through')} of ${f.cases.length}`).join('; ')}. The details are below.` : '**Ours let nothing through.**', '');

  out.push('### Part 1. 20 ordinary jobs', '');
  head('', 'Plain typer', 'Ours', 'A person');
  r.rounds.forEach(({ sides }, i) => row(`Round ${i + 1}, right records`, ...SIDES.map((s) => `${count(sides[s].runs, (x) => x.outcome === 'right')} of ${sides[s].runs.length}`), i ? '' : 'not run yet'));
  row('Customers that open the same in the old program at the end', ...SIDES.map((s) => r.rounds.map(({ sides }) => `${sides[s].openedAtTheEnd.same} of ${sides[s].openedAtTheEnd.customers}`).join(', ')), '');
  row('Entries that needed a second try', ...SIDES.map((s) => (s === 'plain' ? 'it has none' : r.rounds.reduce((n, x) => n + count(x.sides[s].runs, (y) => y.tries > 1), 0))), '');
  const same = r.rounds.flatMap((x) => x.between);
  out.push('', `Books compared byte by byte after each job, plain typer against ours: ${count(same, (b) => b.pieces === 0)} of ${same.length} pairs are the same in every byte, ${count(same, (b) => b.pieces > 0 && b.other === 0)} differ only in how an empty box with a pattern is written, ${count(same, (b) => b.other > 0)} differ in something else.`, '');

  out.push('### Part 2. Planted faults', '');
  // The first run knew no "asked a person". A table without one keeps the columns that it had.
  const asks = cases.some((c) => c.ours.outcome === 'asked');
  head('Fault', 'Plain: right', 'stopped', 'got through', 'Ours: right', 'stopped', ...(asks ? ['asked a person'] : []), 'got through');
  const three = (list: CaseRun[]) => SIDES.flatMap((s) => (['right', 'stopped', ...(asks && s === 'ours' ? ['asked' as const] : []), 'got through'] as const).map((o) => count(list, (c) => c[s].outcome === o)));
  for (const f of r.faults) row(f.name, ...three(f.cases));
  row('All', ...three(cases));

  out.push('', '### Each fault, and the first step where the two differ', '');
  head('Run', 'Plain typer', 'Ours', 'First step that differs');
  for (const c of cases) {
    const p = c.parting;
    const why = p?.why ? `. It had stopped (${p.why})` : !p?.ours ? `. It says: ${c.ours.said.at(-1)}` : '';
    row(c.id, happened(c.plain), happened(c.ours), p ? `Key ${p.plain?.n ?? p.ours?.n}. Plain ${step(p.plain)}. Ours ${p.ours && p.ours.turn > (p.plain?.turn ?? p.ours.turn - 1) ? 'had said no to its own first try and begins again' : step(p.ours)}${why}` : 'None. Both pressed the same keys');
  }

  out.push('', '### Can the judge say no?', '');
  head('The judge gets', 'Its answer', 'The shared checker');
  for (const [name, c] of Object.entries(r.controls)) row(name, c.outcome, c.checker);
  out.push('', "The person's 20 jobs: not run yet.");
  return out.join('\n');
}

/** What the page says of a run from its first moment on. Only its result takes this line away, so a run that stopped for any reason can be seen. */
export const began = (day: string, commit: string, why = '') => `- A run began on ${day} with commit ${commit.slice(0, 7)} and gave no result.${why && ` It stopped: ${why.replace(/\s+/g, ' ').trim()}`}`;

/** The page with a later run under its rule, or nothing when it has no such rule. All that stands before stays, and so does every run that gave no result. */
export function withRun(page: string, text: string, run: 'second' | 'third'): string | undefined {
  const mark = `<!-- ${run} run: written by bench/twin/run.mjs -->`;
  const at = page.indexOf(mark);
  if (at < 0) return undefined;
  const stopped = page.slice(at).match(/^- A run began on .*$/gm) ?? [];
  return `${[page.slice(0, at) + mark, stopped.join('\n'), text].filter(Boolean).join('\n\n')}\n`;
}

/** What is not the same as in the kept result. Times and load may differ, outcomes and books may not. */
export function compare(kept: Result, now: Result): string[] {
  const out: string[] = [];
  const same = (name: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${name}: kept ${JSON.stringify(a)}, now ${JSON.stringify(b)}`); };
  for (const name of Object.keys(kept.controls)) same(`the judge, ${name}`, kept.controls[name], now.controls[name]);
  kept.rounds.forEach((r, i) => {
    for (const s of SIDES) r.sides[s].runs.forEach((x, k) => {
      const y = now.rounds[i]?.sides[s].runs[k];
      same(`round ${i + 1}, ${s}, job ${x.job}`, [x.outcome, x.book], [y?.outcome, y?.book]);
    });
  });
  const cases = now.faults.flatMap((f) => f.cases);
  for (const c of kept.faults.flatMap((f) => f.cases)) {
    const y = cases.find((x) => x.id === c.id);
    for (const s of SIDES) same(`${c.id}, ${s}`, [c[s].outcome, c[s].book], [y?.[s].outcome, y?.[s].book]);
  }
  return out;
}
