// What the page knows, built only from what the learner tells. No rule stands here.
import type { Found, Learning, Stage, Told, Work } from './learner';
import type { Place, Understood } from './rules';

/** `finger`: there is only a finger to point with, so nothing runs here. `ended`: there is a draft. A run without one is `broke`. */
export type Now = 'loading' | 'running' | 'paused' | 'ended' | 'broke' | 'finger';
export interface Lane { work?: Work; lost: boolean }
/** One byte of the new record. `box` = the box it belongs to, `own` = the program fills it itself, neither = nobody knows. */
export interface Cell { byte: number; box?: string; own?: boolean; first?: boolean }
export interface State {
  now: Now;
  stage?: Stage;
  lanes: Lane[];
  boxes: Learning[];
  file?: { name: string; at: number; cells: Cell[] };
  found: Record<string, Found>;
  /** All places are settled: a box without a changed copy has the only column that holds its word. */
  settled: boolean;
  understood?: Understood;
  /** The records that were typed with the finished map. */
  ten: { typed: number; found: number };
  /** the last copy that stopped answering, from 1 */
  lost?: number;
  /** why the run ended early, in English, for the person who has to look into it */
  why?: string;
}
export type Event =
  | Told
  | { t: 'start'; lanes: number }
  | { t: 'finger' }
  | { t: 'begin'; lane: number; work: Work }
  | { t: 'done'; lane: number }
  | { t: 'lost'; lane: number }
  | { t: 'pause'; on: boolean }
  | { t: 'broke'; why: string };

const free = (n: number): Lane[] => Array.from({ length: n }, () => ({ lost: false }));
export const start = (lanes: number): State => ({ now: 'loading', lanes: free(lanes), boxes: [], found: {}, settled: false, ten: { typed: 0, found: 0 } });

/** Puts the bytes of one column into the picture of the file and gives them to a box. */
function mark(file: NonNullable<State['file']>, place: Place, bytes: number[], box: string): NonNullable<State['file']> {
  const from = place.at - file.at;
  return { ...file, cells: file.cells.map((c, i) => (i >= from && i < from + place.len ? { byte: bytes[i] ?? c.byte, box, first: i === from } : c)) };
}

export function next(s: State, e: Event): State {
  switch (e.t) {
    case 'start': return start(e.lanes);
    case 'finger': return { ...start(s.lanes.length), now: 'finger' };
    case 'stage': return { ...s, now: s.now === 'paused' ? 'paused' : 'running', stage: e.stage };
    case 'begin': return { ...s, lanes: s.lanes.map((l, i) => (i === e.lane ? { work: e.work, lost: false } : l)) };
    case 'done': return { ...s, lanes: s.lanes.map((l, i) => (i === e.lane ? { lost: false } : l)) };
    case 'lost': return { ...s, lost: e.lane + 1, lanes: s.lanes.map((l, i) => (i === e.lane ? { lost: true } : l)) };
    case 'boxes': return { ...s, boxes: e.boxes };
    case 'record': return { ...s, file: { name: e.file, at: e.bytes.record.at, cells: e.bytes.bytes.map((byte) => ({ byte })) } };
    case 'found': {
      const { key, column, bytes } = e.found;
      const place = bytes.columns[column];
      return { ...s, found: { ...s.found, [key]: e.found }, boxes: s.boxes.map((b) => (b.key === key ? { ...b, column } : b)), file: s.file && place && mark(s.file, place, bytes.bytes, key) };
    }
    case 'columns': {
      if (!s.file) return s;
      const unknown = (i: number) => e.understood.unknown.some(({ at, len }) => s.file!.at + i >= at && s.file!.at + i < at + len);
      let file = s.file;
      // A box that no copy could change alone keeps the word of the first record.
      for (const b of e.boxes) {
        const place = b.column ? e.places[b.column] : undefined;
        if (place && !s.found[b.key]) file = mark(file, place, [], b.key);
      }
      file = { ...file, cells: file.cells.map((c, i) => (c.box || unknown(i) ? c : { ...c, own: true })) };
      return { ...s, boxes: e.boxes, settled: true, understood: e.understood, file };
    }
    case 'try': return { ...s, ten: { typed: s.ten.typed + Number(e.typed), found: s.ten.found + Number(e.found) } };
    case 'end': return { ...s, now: 'ended', lanes: free(s.lanes.length) };
    case 'pause': return s.now === 'running' && e.on ? { ...s, now: 'paused' } : s.now === 'paused' && !e.on ? { ...s, now: 'running' } : s;
    case 'broke': return { ...s, now: 'broke', why: e.why, lanes: free(s.lanes.length) };
  }
}
