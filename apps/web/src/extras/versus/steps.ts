// What the old program waits for, read from its letters, and what the form needs next. It presses nothing.
import { inside, onMenu, type Frame } from '../../local/driver';
import { BOXES, CODE, keysFor, QUESTIONS, TODAY } from '../../local/sccv';
import type { Vals } from '@1994/contract';

export type Look = Pick<Frame, 'cells' | 'cursor'>;
/** What is asked for: every box as the old program takes it, and a customer number that is free. */
export interface Wish { number: string; values: Vals }
type Box = (typeof BOXES)[number];
/** menu: nothing is open. left, up: another line of the menus is marked, and this arrow leads back. code: the number of the customer. fresh, taken, right and more
 * are its four questions. other: no place that the card needs. */
export type Place = { at: 'menu' | 'left' | 'up' | 'code' | 'fresh' | 'taken' | 'today' | 'right' | 'more' | 'other'; box?: undefined } | { at: 'box'; box: Box };

const ASKS = [['Codigo novo', 'fresh'], ['ja cadastrado', 'taken'], ['Os dados estao corretos', 'right'], ['Deseja continuar', 'more']] as const;
const CORNER = 0xda;
const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);

export function placeOf({ cells, cursor }: Look): Place {
  const f: Frame = { mode: 3, cells, colours: cells, cursor };
  if (onMenu(f)) return { at: 'menu' };
  // A menu hangs from the bar, so its corner is in the third line. A list that opens out of a menu hangs lower, and Escape closes that one.
  if (cells[3 * 80 + cursor[1] - 1] === CORNER) return { at: cursor[1] === 2 ? 'up' : 'left' };
  // The employees and the suppliers have forms that look the same and have their boxes at the same places.
  if (!/Manutencao +de +Clientes/.test(ascii(cells))) return { at: 'other' };
  if (cursor[0] === QUESTIONS[0]) {
    const line = ascii(cells.subarray(cursor[0] * 80, cursor[0] * 80 + 80));
    return { at: ASKS.find(([words]) => line.includes(words))?.[1] ?? 'other' };
  }
  if (inside(f, CODE)) return { at: 'code' };
  if (inside(f, TODAY)) return { at: 'today' };
  const box = BOXES.find((b) => inside(f, b.at));
  return box ? { at: 'box', box } : { at: 'other' };
}

/** The places for a letter in a box. The program writes the marks between them by itself. */
const slots = ({ at, pattern }: Box) => (pattern ? [...pattern].flatMap((c, i) => ('9X'.includes(c) ? [i] : [])) : Array.from({ length: at[2] }, (_, i) => i));
/** A box that is full lets the cursor go by itself. Enter there would go past the next one too. */
export const fills = (box: Box, { values }: Wish) => keysFor(box, values[box.key]!).length === slots(box).length;

/** What stands in a box of the form. Marks between letters do not count there, because the form puts them in by itself. */
const bare = (text: string, marks: boolean) => (marks ? text.toUpperCase().trimStart() : text.toUpperCase().replace(/[^A-Z0-9]/g, ''));
/** What the form needs next, in the order of its boxes: this box, or the button behind which it is, or Save. It reads the form and changes nothing. */
export type FormStep = { at: 'box'; key: string; value: string } | { at: 'more' | 'save' };
export function formStep(form: ParentNode, wish: Wish): FormStep {
  let behind = false;
  for (const box of BOXES) {
    // No card names the group, and the form fills it by itself.
    if (box.key === 'group') continue;
    const want = wish.values[box.key] ?? '';
    const marks = !box.pattern;
    const field = form.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${box.key}"]`);
    if (!field) { behind ||= bare(want, marks) !== ''; continue; }
    if (bare(field.value, marks).trimEnd() !== bare(want, marks)) return { at: 'box', key: box.key, value: want };
  }
  return { at: behind ? 'more' : 'save' };
}
