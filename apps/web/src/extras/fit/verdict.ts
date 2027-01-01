// From answers and findings to one of four answers. It only looks lines up in the table.
import { DOCTOR, LETTERS, QUESTIONS, RULES, type Asked, type Letters, type Point, type Rule } from './rules';

export type Answers = { [K in Asked]?: (typeof QUESTIONS)[K][number] } & { letters?: Letters };
/** One thing that was read out of the files, with the words for its sentence. */
export interface Finding { point: Point; when: string; values?: Record<string, string | number> }
/** Where a line comes from. It goes when its source goes, and the same line from two sources stands twice. */
export type Source = 'person' | 'folder' | 'screen';
export interface Row { rule: Rule; source: Source; values?: Finding['values'] }
export type Verdict = 'open' | 'unknown' | 'works' | 'limits' | 'leave';
/** `missing`: what has to be there before anybody can say yes. It is empty when everything is there, but something has to be put right. */
export interface Sheet { verdict: Verdict; open: number; points: Row[]; doctor: Row[]; notSeen: Point[]; missing: ('folder' | Point)[] }

/** The lines that decide come first, and before them those that have to be put right. */
const ORDER: Rule['mark'][] = ['notFound', 'partly', 'notTried', 'yourWord', 'works'];
const decisive = (rows: Row[]) => rows.toSorted((a, b) => Number(!a.rule.wait) - Number(!b.rule.wait) || ORDER.indexOf(a.rule.mark) - ORDER.indexOf(b.rule.mark));
const ASKED = [...Object.keys(QUESTIONS), 'letters'] as (Asked | 'letters')[];

export function rowOf({ point, when, values }: Finding, source: Source): Row {
  const rule = RULES.find((r) => r.point === point && r.when === when);
  if (!rule) throw new Error(`no rule for ${point} ${when}`);
  return { rule, source, values };
}

/** `folder`: what the doctor read in the program's folder. `screen`: what one saved screen shows. */
export function weigh(answers: Answers, folder?: Finding[], screen?: Finding[]): Sheet {
  const found = [...(folder ?? []).map((f) => rowOf(f, 'folder')), ...(screen ?? []).map((f) => rowOf(f, 'screen'))];
  const at = (point: Point) => found.filter((r) => r.rule.point === point);
  // A person who saw the program knows more than one saved screen.
  const said = { ...answers, screen: answers.screen ?? (at('screen').some((r) => r.rule.when === 'letters') ? 'letters' : undefined) };
  const points = ASKED.flatMap((point): Row[] => {
    const when = said[point];
    if (when === undefined) return [];
    return [rowOf({ point, when: point === 'letters' ? LETTERS[when as Letters] : when }, 'person')];
  });
  points.push(...at('screen').filter((r) => r.rule.when === 'failed'), ...(folder ? at('files') : [rowOf({ point: 'files', when: 'unread' }, 'folder')]), ...at('keys'));

  // The person says yes: then the line above says it all, and a trace of it in the files adds nothing.
  const doctor = DOCTOR.flatMap((point) => (point === 'key' && said.key === 'yes' ? [] : at(point)));
  const open = ASKED.filter((point) => said[point] === undefined).length;
  const all = [...points, ...doctor];
  const waits = all.filter((r) => r.rule.wait);
  // A yes needs a whole program and at least one file of the book that was read. Nothing found against it is not enough.
  const lacks = new Set<Point>(waits.filter((r) => r.rule.wait === 'missing').map((r) => r.rule.point));
  if (!at('system').length) lacks.add('system');
  const read = at('files').some((r) => ['dbase', 'some', 'damaged'].includes(r.rule.when) && Number(r.values?.n) > 0);
  // As long as nobody says which program it is, nobody knows which files are its own either.
  const pick = at('system').some((r) => r.rule.when === 'pick');
  if (!read && !pick && !waits.some((r) => r.rule.point === 'files')) lacks.add('files');
  const missing = folder ? [...lacks] : ['folder' as const, ...[...lacks].filter((p) => p !== 'system' && p !== 'files')];
  const fine = all.every((r) => r.rule.mark === 'works' || r.rule.mark === 'yourWord');
  const verdict = all.some((r) => r.rule.stop) ? 'leave' : open ? 'open' : missing.length || waits.length ? 'unknown' : fine ? 'works' : 'limits';
  // "Looked for and not seen" is true only when there was a whole program to look at.
  const looked = at('system').some((r) => ['dos', 'packed', 'com'].includes(r.rule.when));
  return { verdict, open, points: decisive(points), doctor: decisive(doctor), notSeen: looked ? DOCTOR.filter((p) => !at(p).length && !(p === 'key' && said.key === 'yes')) : [], missing };
}
