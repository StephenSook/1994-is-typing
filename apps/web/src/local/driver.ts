// Types one customer into SCCV, or opens one, and reads every box back. It knows bytes and places, not what they mean.
import { CODE, QUESTIONS, TODAY } from './sccv';

export interface Frame { mode: number; cells: Uint8Array; colours: Uint8Array; cursor: readonly [number, number] }
/** The old computer, as much of it as the driver needs. */
export interface Pc {
  frame(): Frame;
  /** Keys that the program did not take yet. */
  waiting(): number;
  press(letter: number, scan?: number): void;
  now(): number;
  sleep(ms: number): Promise<void>;
}
export type At = readonly [row: number, col: number, length: number];
export interface PlanBox { key: string; at: At; type: Uint8Array; want: Uint8Array; number: boolean }
export interface Plan {
  code: Uint8Array;
  boxes: PlanBox[];
  /** Hash of the fixed words of the form. */
  print: string;
  /** Milliseconds between two letters. */
  pace: number;
}
/** starting: the program stands at its menu with its files closed, and nothing of this entry was typed yet. checking: the save key is pressed. */
export type Step = { key: string; phase: 'started' | 'matched' | 'failed' } | { step: 'starting' } | { step: 'checking' };
export type Tell = (step: Step) => void;

/** refused: the old program would not take it. stopped: the screen was not what it must be, so nothing more was typed.
 *  touched: the disk was not as it was given any more before our first key, so nothing was typed at all. */
export class Stop extends Error {
  constructor(readonly how: 'refused' | 'stopped' | 'touched', readonly reason: string) { super(`${how}: ${reason}`); }
}

const ENTER = [13, 0x1c] as const;
const LIMIT = 8000;
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const WORDS = {
  title: ascii('S.C.C.V - Controle de Concessionaria'), newCode: ascii('Codigo novo'), known: ascii('ja cadastrado'),
  correct: ascii('Os dados estao corretos'), again: ascii('Deseja continuar'), question: ascii('(S/N)?'),
};

function has(row: Uint8Array, words: Uint8Array) {
  for (let i = 0; i + words.length <= row.length; i++) if (words.every((b, k) => row[i + k] === b)) return true;
  return false;
}
const line = (f: Frame, row: number) => f.cells.subarray(row * 80, row * 80 + 80);
export const inside = ({ cursor: [r, c] }: Frame, [row, col, length]: At) => r === row && c >= col && c < col + length;
const same = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

/** A box without the spaces that fill it. A number also without its marks and the zeros in front. */
export function boxBytes(f: Frame, [row, col, length]: At, number = false): Uint8Array {
  const raw = f.cells.subarray(row * 80 + col, row * 80 + col + length);
  if (number) {
    const digits = raw.filter((b) => b >= 48 && b <= 57);
    const first = digits.findIndex((b) => b !== 48);
    return first < 0 ? digits.slice(-1) : digits.slice(first);
  }
  let end = raw.length;
  while (end && raw[end - 1] === 32) end--;
  return raw.slice(0, end);
}

/** SHA-256 over the 2,000 letters of the screen, with every place that may change blanked out. */
export async function screenPrint(f: Frame, boxes: readonly At[]) {
  const cells = f.cells.slice();
  for (const [row, col, length] of [CODE, TODAY, QUESTIONS, ...boxes]) cells.fill(32, row * 80 + col, row * 80 + col + length);
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', cells)), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function until(pc: Pc, test: (f: Frame) => boolean, why: string, limit = LIMIT) {
  const end = pc.now() + limit;
  for (let good = 0; ;) {
    const f = pc.frame();
    if (f.mode !== 3) throw new Stop('stopped', `screen mode ${f.mode}`);
    // Twice in a row, because the program moves its cursor around while it paints.
    good = test(f) ? good + 1 : 0;
    if (good === 2) return f;
    if (pc.now() > end) throw new Stop('stopped', why);
    await pc.sleep(4);
  }
}

async function press(pc: Pc, letter: number, scan = 0) {
  const end = pc.now() + LIMIT;
  while (pc.waiting()) {
    if (pc.now() > end) throw new Stop('stopped', 'the program does not take keys');
    await pc.sleep(2);
  }
  pc.press(letter, scan);
}

/** The first menu, with the cursor on its first line and nothing else open. */
export const onMenu = (f: Frame) => f.mode === 3 && f.cursor[0] === 4 && f.cursor[1] === 2 && has(line(f, 1), WORDS.title)
  && line(f, 4)[2] === 32 && line(f, 4)[3] === 77 && line(f, 10).every((b) => b === 32);
export const menu = (pc: Pc) => until(pc, onMenu, 'no menu');

/** From a record that stands open, or from the question about a new number, back to the menu. R and N go back to the number, and Escape leaves the form. */
async function home(pc: Pc) {
  const asks = line(pc.frame(), 23);
  const back = has(asks, WORDS.known) ? 82 : has(asks, WORDS.newCode) ? 78 : undefined;
  if (!back) return;
  await press(pc, back);
  await until(pc, (f) => inside(f, CODE), 'the record does not close');
  await press(pc, 27, 1);
}

async function letters(pc: Pc, at: At, text: Uint8Array, pace: number) {
  for (const letter of text) {
    const before = pc.frame().cursor;
    await press(pc, letter);
    const end = pc.now() + 2000;
    for (;;) {
      const [r, c] = pc.frame().cursor;
      if (r !== before[0] || c !== before[1]) break;
      if (pc.now() > end) throw new Stop('refused', 'letter');
      await pc.sleep(2);
    }
    if (pace) await pc.sleep(pace);
  }
  // A full box goes on by itself. Enter there would skip the next one.
  await pc.sleep(20);
  if (inside(pc.frame(), at)) await press(pc, ...ENTER);
}

async function enterCode(pc: Pc, code: Uint8Array, pace: number, atMenu: () => void = () => undefined) {
  await home(pc);
  await menu(pc);
  atMenu();
  await press(pc, ...ENTER);
  await until(pc, (f) => inside(f, CODE), 'no customer form');
  await letters(pc, CODE, code, pace);
  const f = await until(pc, (now) => has(line(now, 23), WORDS.newCode) || has(line(now, 23), WORDS.known), 'no answer to the customer number');
  return has(line(f, 23), WORDS.known);
}

/** Types a new customer, presses save, and goes back to the menu, where the program has closed its files. */
export async function typeCustomer(pc: Pc, plan: Plan, tell: Tell) {
  const { boxes, pace } = plan;
  if (await enterCode(pc, plan.code, pace, () => { tell({ step: 'starting' }); })) throw new Stop('stopped', 'the customer number is taken');
  await press(pc, 83); // S
  await until(pc, (f) => inside(f, boxes[0]!.at), 'no empty form');
  const places = boxes.map((b) => b.at);
  if ((await screenPrint(pc.frame(), places)) !== plan.print) throw new Stop('stopped', 'this is not the form we know');

  for (const [i, box] of boxes.entries()) {
    const last = i === boxes.length - 1;
    // The date of today stands before the last box. The program filled it in, so Enter goes past it.
    if (last) {
      await until(pc, (f) => inside(f, TODAY), 'the cursor is not in the date');
      await press(pc, ...ENTER);
    }
    await until(pc, (f) => inside(f, box.at), `the cursor is not in the box ${box.key}`);
    tell({ key: box.key, phase: 'started' });
    await letters(pc, box.at, box.type, pace);
    const next: At = last ? QUESTIONS : i === boxes.length - 2 ? TODAY : boxes[i + 1]!.at;
    try {
      await until(pc, (f) => inside(f, next), 'stays', 2000);
    } catch (error) {
      if (!(error instanceof Stop) || !inside(pc.frame(), box.at)) throw error;
      tell({ key: box.key, phase: 'failed' });
      throw new Stop('refused', box.key); // the box did not let the cursor go
    }
    if (!same(boxBytes(pc.frame(), box.at, box.number), box.want)) {
      tell({ key: box.key, phase: 'failed' });
      throw new Stop('stopped', `the box ${box.key} shows something else`);
    }
    tell({ key: box.key, phase: 'matched' });
  }

  const review = await until(pc, (f) => has(line(f, 23), WORDS.correct) && has(line(f, 23), WORDS.question), 'no save question');
  if ((await screenPrint(review, places)) !== plan.print) throw new Stop('stopped', 'the form changed while we typed');
  for (const box of boxes) if (!same(boxBytes(pc.frame(), box.at, box.number), box.want)) throw new Stop('stopped', `the box ${box.key} changed`);
  if (!same(boxBytes(pc.frame(), CODE, true), plan.code)) throw new Stop('stopped', 'the customer number changed');
  await press(pc, 83);
  tell({ step: 'checking' });
  await until(pc, (f) => has(line(f, 23), WORDS.again), 'no answer after save');
  await press(pc, 78); // N: leave the form
  await menu(pc);
}

export interface Shown { code: Uint8Array; boxes: Uint8Array[] }
/** Opens the customer again and gives back what each box shows, or nothing when the program does not find it. Nothing is changed. */
export async function openCustomer(pc: Pc, plan: Plan): Promise<Shown | undefined> {
  if (!(await enterCode(pc, plan.code, 0))) return undefined;
  const f = await until(pc, (now) => has(line(now, 23), WORDS.known), 'the record is not open');
  if ((await screenPrint(f, plan.boxes.map((b) => b.at))) !== plan.print) throw new Stop('stopped', 'this is not the form we know');
  return { code: boxBytes(f, CODE, true), boxes: plan.boxes.map((b) => boxBytes(f, b.at)) };
}
