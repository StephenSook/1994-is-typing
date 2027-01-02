// The runs of a whole series, kept in this browser until the file is saved. Every run that was begun stays in it.
import { SERIES, type Turn, type Way } from './cards';
import type { HandEnd } from './hand';
import type { Run } from './run';

const NAME = '1994:by-hand';
const ENDED = `${NAME}:ended`;
const UNREAD = `${NAME}:unread`;
/** One side that is over and that the judge has not seen yet. */
export interface Ended { id: string; way: Way; end: HandEnd }
export type Runs = ReturnType<typeof openRuns>;

const packed = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); };
const unpacked = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export function openRuns(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage) {
  const read = (): Run[] | undefined => { try { const all = JSON.parse(store.getItem(NAME) ?? '[]') as Run[]; return Array.isArray(all) ? all : undefined; } catch { return undefined; } };
  // What cannot be read is put aside and not written over.
  if (!read()) { store.setItem(UNREAD, store.getItem(NAME)!); store.removeItem(NAME); }
  const all = () => read() ?? [];
  return {
    all,
    put(run: Run) {
      const runs = all();
      const at = runs.findIndex((r) => r.id === run.id);
      if (at < 0) runs.push(run); else runs[at] = run;
      store.setItem(NAME, JSON.stringify(runs));
    },
    /** With its files, so a page that is closed before the judge is done can ask the judge again. */
    hold({ id, way, end: { files, typed, ended, counted } }: Ended) {
      store.setItem(ENDED, JSON.stringify({ id, way, counted, typed: +typed, ended: +ended, files: files?.map(([name, bytes]) => [name, packed(bytes)]) }));
    },
    held(): Ended | undefined {
      const text = store.getItem(ENDED);
      if (!text) return undefined;
      const { id, way, counted, typed, ended, files } = JSON.parse(text) as { id: string; way: Way; counted: HandEnd['counted']; typed: number; ended: number; files?: [string, string][] };
      return { id, way, end: { counted, typed: new Date(typed), ended: new Date(ended), files: files?.map(([name, b]): [string, Uint8Array] => [name, unpacked(b)]) } };
    },
    letGo: () => { store.removeItem(ENDED); },
  };
}

export const other = (way: Way): Way => (way === 'hand' ? 'form' : 'hand');
/** The side of this run that nobody has begun yet. */
export const open = (run: Run): Way | undefined => [run.first, other(run.first)].find((way) => !run[way] && !run.left.includes(way));
/** The first card of the list that nobody has begun. Nothing when all of them were. */
export const nextTurn = (runs: readonly Run[]): Turn | undefined => SERIES.find((t) => !runs.some((r) => r.card === t.card));
