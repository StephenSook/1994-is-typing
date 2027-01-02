// What the old program waits for, read from its letters, and whether a key is the one that the card asks for next. It presses nothing.
import { boxBytes, inside, onMenu, type At, type Frame } from '../../local/driver';
import { BOXES, CODE, keysFor, plain, QUESTIONS, shownFor, TODAY } from '../../local/sccv';
import type { Vals } from '@1994/contract';

export type Look = Pick<Frame, 'cells' | 'cursor'>;
/** What is asked for: every box as the old program takes it, a customer number that is free, and the numbers that are taken. */
export interface Wish { number: string; taken: readonly string[]; values: Vals }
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

const shows = ({ cells, cursor }: Look, at: At, number = false) => ascii(boxBytes({ mode: 3, cells, colours: cells, cursor }, at, number));
const ANSWER = { fresh: 'S', taken: 'R', right: 'S', more: 'N' } as const;
/** Keys that only move or take back. They are counted, and none of them is called wrong. */
const MENDS = new Set(['Backspace', 'Delete', 'Insert', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown', 'Escape']);

/** Does this box say on the screen what the card says? */
function holds(look: Look, box: Box, wish: Wish): boolean {
  const asked = shownFor(box, wish.values[box.key]!);
  const now = shows(look, box.at, box.kind === 'number');
  return (box.pattern ? plain(now) : now.toUpperCase()) === (box.kind === 'number' ? asked : box.pattern ? plain(asked) : asked);
}

/** Is this key another one than the card asks for at this place? `key` is its name in the browser, and `look` the screen right before it went in. */
export function isWrong(look: Look, key: string, wish: Wish): boolean {
  if (MENDS.has(key)) return false;
  const place = placeOf(look);
  const { at } = place;
  if (at === 'menu' || at === 'today') return key !== 'Enter';
  if (at === 'other' || at === 'left' || at === 'up') return true;
  // The card names no customer number, and the program does not say which one is next. So every free one is right, and Enter without one opens the program's own list.
  if (at === 'code') { const has = shows(look, CODE, true); return key === 'Enter' ? wish.taken.includes(has) : !/^\d$/.test(key); }
  // Going back to mend a box is no wrong key.
  if (at === 'right' && key.toUpperCase() === 'N') return BOXES.every((b) => holds(look, b, wish));
  if (at !== 'box') return key.toUpperCase() !== ANSWER[at];
  const { box } = place;
  const want = keysFor(box, wish.values[box.key]!);
  if (key !== 'Enter') return key.toUpperCase() !== want[slots(box).indexOf(look.cursor[1] - box.at[1])];
  return !holds(look, box, wish);
}

/** One letter for the form. Marks between letters do not count there, because the form puts them in by itself. */
const bare = (text: string, marks: boolean) => (marks ? text.toUpperCase().trimStart() : text.toUpperCase().replace(/[^A-Z0-9]/g, ''));
/** The same question for the form of the phone: `value` is what stands in the box after the letter, and `end` where the cursor is then. */
export function isWrongIn(key: string, value: string, end: number, wish: Wish): boolean {
  const box = BOXES.find((b) => b.key === key);
  if (!box) return false;
  const marks = !box.pattern;
  const now = bare(value.slice(0, end), marks);
  const last = bare(value.slice(end - 1, end), marks);
  const want = bare(wish.values[key] ?? '', marks);
  // A mark that the card has too, such as the point in a number, is no letter.
  return last ? now.at(-1) !== want[now.length - 1] : marks ? value.trim() === '' : !/[\s().-]/.test(value[end - 1] ?? '');
}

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
