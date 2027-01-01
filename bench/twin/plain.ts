// The plain typer: a common method, rebuilt by us. It knows the keys of the form and waits a fixed time after each one.
// It reads no screen and checks no file. What it knows is what a careful person writes down after an hour with the program.
import type { Pc } from '../../apps/web/src/local/driver';
import type { BOXES } from '../../apps/web/src/local/sccv';

type Box = (typeof BOXES)[number];
export interface Pace { letter: number; box: number; screen: number }
/** letter, scan code, and how long to wait after it. */
export type Key = readonly [letter: number, scan: number, wait: number];

/** 5/20/50 was the first pace that saved every tuning entry. This one is four to five times slower, to be safe. See docs/results/twin.md. */
export const PACE: Pace = { letter: 20, box: 100, screen: 200 };

/** The date of today stands before the last box. The program filled it in, so Enter goes past it. */
export function plainKeys(number: number, values: Record<string, string>, boxes: readonly Box[], encode: (text: string) => Uint8Array, pace: Pace): Key[] {
  const keys: Key[] = [];
  const enter = (wait: number) => keys.push([13, 0x1c, wait]);
  const letter = (text: string, wait: number) => { for (const b of encode(text)) keys.push([b, 0, wait]); };
  enter(pace.screen); // Clientes, Manutencao
  letter(String(number), pace.letter);
  enter(pace.screen);
  letter('S', pace.screen); // a new number: yes
  boxes.forEach((box, i) => {
    if (i === boxes.length - 1) enter(pace.box);
    const [text, room] = forBox(box, values[box.key] ?? '');
    letter(text, pace.letter);
    // A full box goes on by itself. Enter there would skip the next one.
    if (encode(text).length < room) enter(pace.box);
    else keys.push([...keys.pop()!.slice(0, 2), pace.box] as unknown as Key);
  });
  keys.push([...keys.pop()!.slice(0, 2), pace.screen] as unknown as Key);
  letter('S', pace.screen); // the data are right: yes, save
  letter('N', pace.screen); // go on: no, back to the menu
  return keys;
}

/** What goes into one box, and how many letters fill it. The program prints the marks of a pattern itself. */
function forBox(box: Box, value: string): [string, number] {
  if (!box.pattern) return [value, box.at[2]];
  const bare = value.replace(/[^\p{L}\p{N}]/gu, '');
  const text = box.kind === 'date' && bare.length === 8 ? bare.slice(0, 4) + bare.slice(6) : bare;
  return [text, [...box.pattern].filter((c) => c === '9' || c === 'X').length];
}

export async function typePlain(pc: Pick<Pc, 'press' | 'sleep'>, keys: readonly Key[]) {
  for (const [letter, scan, wait] of keys) {
    pc.press(letter, scan);
    await pc.sleep(wait);
  }
}
