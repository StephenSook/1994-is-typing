// From answers and findings to one of three answers. The page looks for what stops a program. It never says that one will work.
import { LETTERS, POINTS, QUESTIONS, RULES, type Asked, type Letters, type Mark, type Point, type Rule } from './rules';

export type Answers = { [K in Asked]?: (typeof QUESTIONS)[K][number] } & { letters?: Letters };
/** One thing that was read out of the files, with the words for its sentence. */
export interface Finding { point: Point; when: string; values?: Record<string, string | number> }
export interface Line { rule: Rule; values?: Finding['values'] }
/** One topic, with everything that is known about it. `mark`: the weakest of its lines. */
export interface Row { point: Point; mark: Mark; lines: Line[] }
export type Verdict = 'stops' | 'unknown' | 'nothing';
/** `missing`: what has to be there, or has to be put right, before there is an answer. */
export interface Sheet { verdict: Verdict; rows: Row[]; missing: ('folder' | Point)[] }

/** The weaker word wins, and the weakest topic stands first. */
const WEAK: Mark[] = ['stops', 'open', 'said', 'looked'];
const ASKED = [...Object.keys(QUESTIONS), 'letters'] as (Asked | 'letters')[];

export function lineOf({ point, when, values }: Finding): Line {
  const rule = RULES.find((r) => r.point === point && r.when === when);
  if (!rule) throw new Error(`no rule for ${point} ${when}`);
  return { rule, values };
}

/** `folder`: what the doctor read in the program's folder. `screen`: what one saved screen shows. */
export function weigh(answers: Answers, folder?: Finding[], screen: Finding[] = []): Sheet {
  const said = ASKED.flatMap((point): Finding[] => {
    const when = answers[point];
    return when === undefined ? [] : [{ point, when: point === 'letters' ? LETTERS[when as Letters] : when }];
  });
  const found = [...said, ...(folder ?? []), ...screen].map(lineOf);
  const rows = POINTS.flatMap((point): Row[] => {
    const all = found.filter((l) => l.rule.point === point);
    const stops = all.filter((l) => l.rule.mark === 'stops');
    const lines = (stops.length ? stops : all).toSorted((a, b) => WEAK.indexOf(a.rule.mark) - WEAK.indexOf(b.rule.mark));
    return lines.length ? [{ point, mark: lines[0]!.rule.mark, lines }] : [];
  });
  const waits = (row: Row) => row.lines.some((l) => l.rule.wait);
  const asked = ASKED.filter((point) => !rows.some((r) => r.point === point && r.lines.some((l) => l.rule.mark !== 'open' || l.rule.wait)));
  // Without a word about a program nothing was looked at, and then nothing found says nothing.
  const missing = [...(!folder ? ['folder' as const] : rows.some((r) => r.point === 'system') ? [] : ['system' as const]), ...asked, ...rows.filter(waits).map((r) => r.point)];
  return {
    verdict: rows.some((r) => r.mark === 'stops') ? 'stops' : missing.length ? 'unknown' : 'nothing',
    rows: rows.toSorted((a, b) => WEAK.indexOf(a.mark) - WEAK.indexOf(b.mark) || Number(waits(b)) - Number(waits(a))),
    missing,
  };
}
