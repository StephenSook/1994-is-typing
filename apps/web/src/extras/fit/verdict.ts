// From answers and findings to one of two answers: something stops the program, or only a try can tell. Files can never say that a program will
// work, so there is no better answer than the second one, however much was read.
import { LETTERS, POINTS, QUESTIONS, RULES, type Asked, type Letters, type Mark, type Point, type Rule } from './rules';

export type Answers = { [K in Asked]?: (typeof QUESTIONS)[K][number] } & { letters?: Letters };
/** One thing that was read out of the files, with the words for its sentence. */
export interface Finding { point: Point; when: string; values?: Record<string, string | number> }
export interface Line { rule: Rule; values?: Finding['values'] }
/** One topic in one part of the sheet. */
export interface Row { point: Point; lines: Line[] }
export type Verdict = 'stops' | 'onlyTry';
/** `missing`: what the person has not told yet. */
export interface Sheet { verdict: Verdict; rows: Record<Mark, Row[]>; missing: ('folder' | Point)[] }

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
  const of = (mark: Mark) => POINTS.flatMap((point): Row[] => {
    const lines = found.filter((l) => l.rule.point === point && l.rule.mark === mark);
    return lines.length ? [{ point, lines }] : [];
  });
  const rows = { stops: of('stops'), looked: of('looked'), open: of('open'), said: of('said') };
  const told = (point: Point) => said.some((f) => f.point === point) || (point === 'screen' && screen.some((f) => f.when === 'seen'));
  return { verdict: rows.stops.length ? 'stops' : 'onlyTry', rows, missing: [...(folder ? [] : ['folder' as const]), ...ASKED.filter((point) => !told(point))] };
}
