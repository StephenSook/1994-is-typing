// From answers and findings to one of three answers. It only looks lines up in the table.
import { DOCTOR, LETTERS, QUESTIONS, RULES, type Asked, type Letters, type Point, type Rule } from './rules';

export type Answers = { [K in Asked]?: (typeof QUESTIONS)[K][number] } & { letters?: Letters };
/** One thing that was read out of the files, with the words for its sentence. */
export interface Finding { point: Point; when: string; values?: Record<string, string | number> }
export interface Row { rule: Rule; values?: Finding['values'] }
export type Verdict = 'open' | 'works' | 'limits' | 'leave';
export interface Sheet { verdict: Verdict; open: number; points: Row[]; doctor: Row[]; notSeen: Point[] }

/** The lines that decide come first. */
const ORDER: Rule['mark'][] = ['notFound', 'partly', 'notTried', 'yourWord', 'works'];
const decisive = (rows: Row[]) => rows.toSorted((a, b) => ORDER.indexOf(a.rule.mark) - ORDER.indexOf(b.rule.mark));
const ASKED = [...Object.keys(QUESTIONS), 'letters'] as (Asked | 'letters')[];

export function rowOf({ point, when, values }: Finding): Row {
  const rule = RULES.find((r) => r.point === point && r.when === when);
  if (!rule) throw new Error(`no rule for ${point} ${when}`);
  return { rule, values };
}

/** `folder`: what the doctor read in the program's folder. `screen`: what one saved screen shows. */
export function weigh(answers: Answers, folder?: Finding[], screen?: Finding[]): Sheet {
  const found = [...(folder ?? []), ...(screen ?? [])];
  // A person who saw the program knows more than one saved screen.
  const said = { ...answers, screen: answers.screen ?? found.find((f) => f.point === 'screen')?.when as Answers['screen'] };
  const points = ASKED.flatMap((point): Row[] => {
    const when = said[point];
    if (when === undefined) return [];
    return [rowOf({ point, when: point === 'letters' ? LETTERS[when as Letters] : when })];
  });
  const at = (point: Point) => found.filter((f) => f.point === point);
  points.push(...(at('files').length ? at('files') : [{ point: 'files' as const, when: 'unread' }]).map(rowOf), ...at('keys').map(rowOf));

  // The person says yes: then the line above says it all, and a trace of it in the files adds nothing.
  const doctor = DOCTOR.flatMap((point) => (point === 'key' && said.key === 'yes' ? [] : at(point).map(rowOf)));
  const open = ASKED.filter((point) => said[point] === undefined).length;
  const all = [...points, ...doctor];
  const verdict = all.some((r) => r.rule.stop) ? 'leave' : open ? 'open' : all.every((r) => r.rule.mark === 'works' || r.rule.mark === 'yourWord') ? 'works' : 'limits';
  return { verdict, open, points: decisive(points), doctor: decisive(doctor), notSeen: folder ? DOCTOR.filter((p) => !at(p).length && !(p === 'key' && said.key === 'yes')) : [] };
}
