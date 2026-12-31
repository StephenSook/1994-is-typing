// What each byte of the old screen looks like, by the name of its letter table.
// letters.json is written by ../fonts/atlas.py from the machine's own tables.
import data from './letters.json';

interface Letters {
  across: number;
  /** In the order of the pictures. Picture 0 is the empty box, so the first letter is picture 1. */
  letters: string;
  own: string;
  missing: string;
  low: string;
  /** other: the few plain bytes that mean another letter in this table. */
  tables: Record<string, { high: string; sha: string; other?: Record<string, string> }>;
}
export const LETTERS: Letters = data;
export const TABLE_NAMES = Object.keys(LETTERS.tables);
/** letter -> number of its picture */
export const GLYPHS: ReadonlyMap<string, number> = new Map([...LETTERS.letters].map((c, i) => [c, i + 1]));

export interface LetterTable {
  name: string;
  /** false: nobody proved this table. Bytes above 126 then show an empty box, never a guess. */
  known: boolean;
  sha: string | null;
  letters: (string | undefined)[];
  glyphs: Uint16Array;
}

const NONE = '\ufffd';
const made = new Map<string, LetterTable>();

export function letterTable(name: string): LetterTable {
  const old = made.get(name);
  if (old) return old;
  const found = Object.hasOwn(LETTERS.tables, name) ? LETTERS.tables[name] : undefined;
  const letters = Array.from({ length: 256 }, (_, b) => {
    if (b < 32) return LETTERS.low[b];
    if (b < 127) return found?.other?.[b] ?? String.fromCharCode(b);
    if (b === 127) return '\u2302';
    const c = found?.high[b - 128];
    return c === NONE ? undefined : c;
  });
  const table = { name, known: found !== undefined, sha: found?.sha ?? null, letters, glyphs: Uint16Array.from(letters, (c) => (c === undefined ? 0 : (GLYPHS.get(c) ?? 0))) };
  made.set(name, table);
  return table;
}

/** Letters of this table that no font here can draw. The page can say so before a shop picks the table. */
export const missingLetters = (name: string): string[] => letterTable(name).letters.filter((c): c is string => c !== undefined && !GLYPHS.has(c));
