// The old screen as real text, for screen readers and for copying.
import { letterTable } from './letters.ts';
import type { ScreenState } from './state.ts';

/** One string per row. Frame lines and shades become free places, because they are no words. */
export function screenText(s: ScreenState): string[] {
  const { letters } = letterTable(s.table);
  return Array.from({ length: s.rows }, (_, row) =>
    Array.from(s.cells.subarray(row * s.cols, (row + 1) * s.cols), (b) => {
      const c = letters[b];
      return c === undefined || (c >= '\u2500' && c <= '\u259f') ? ' ' : c;
    }).join('').trimEnd());
}

/** "Nome......: MARIA" is read as "Nome: MARIA". */
const spoken = (row: string) => row.replace(/\.{2,}/g, '').replace(/\s+/g, ' ').trim();

/** What to say after the screen came to rest. Empty when no word changed. */
export function news(before: ScreenState | null, after: ScreenState): string {
  const old = before && before.rows === after.rows ? screenText(before) : [];
  const rows = screenText(after);
  const changed = rows.flatMap((r, i) => (r !== (old[i] ?? '') && spoken(r) ? [i] : []));
  const say = changed.length <= 3 ? changed : [...new Set([changed[0]!, after.cursor[0]])];
  return say.map((i) => spoken(rows[i] ?? '')).filter(Boolean).join('. ');
}
