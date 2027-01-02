// Counts what a person presses, on both sides with the same rule. It only listens: the page gets every key and every tap as always.
import type { Measured } from './run';

export type Counted = Pick<Measured, 'keys' | 'taps' | 'helped'>;
const ONLY_HELD = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn', 'Dead', 'Process', 'Unidentified']);

/** How many letters came in between these two words. What stood before and after them is not new. */
export function entered(before: string, after: string): number {
  const [a, b] = [[...before], [...after]];
  let start = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return b.length - start - end;
}

/** A letter counts when it arrives in a box, because a keyboard on glass names no key. An accent that is put together arrives twice, its mark and then the letter, and counts twice.
 *  Every other key counts when it goes down. */
export function countIn(place: HTMLElement) {
  const all: Counted = { keys: 0, taps: 0, helped: false };
  const was = new WeakMap<EventTarget, string>();
  /** The last key had a name, so what it takes away is counted already. */
  let named = false;
  let tapped = false;
  const stop = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(name: K, run: (e: HTMLElementEventMap[K]) => void) =>
    place.addEventListener(name, (e) => { run(e); }, { capture: true, signal: stop.signal });
  const isBox = (t: EventTarget | null): t is HTMLInputElement | HTMLTextAreaElement => t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && !['radio', 'checkbox', 'button', 'submit'].includes(t.type));
  on('pointerdown', () => { all.taps++; tapped = true; });
  on('keydown', ({ key, target }) => {
    tapped = false;
    named = !ONLY_HELD.has(key) && (key.length > 1 || !isBox(target));
    if (named) all.keys++;
  });
  on('beforeinput', ({ target }) => { if (isBox(target)) was.set(target, target.value); });
  on('input', (e) => {
    const { target } = e;
    if (!isBox(target)) return;
    const how = (e as InputEvent).inputType ?? '';
    if (how.startsWith('delete')) { if (!named) all.keys++; named = false; return; }
    const before = was.get(target) ?? '';
    const letters = entered(before, target.value);
    // A keyboard on glass may take a letter away without saying so, and a letter over a marked one that is the same is a letter too.
    all.keys += letters || (how === 'insertText' || (!named && target.value.length < before.length) ? 1 : 0);
    was.set(target, target.value);
    // The box for a whole message fills the others, so any use of it is marked.
    if (letters > 1 || target instanceof HTMLTextAreaElement || !['insertText', 'insertCompositionText'].includes(how)) all.helped = true;
  });
  // A list of the browser says nothing of the taps inside it, only what was taken.
  on('change', (e) => { if (e.target instanceof HTMLSelectElement && tapped) all.taps++; });
  return { all, stop: () => stop.abort() };
}
