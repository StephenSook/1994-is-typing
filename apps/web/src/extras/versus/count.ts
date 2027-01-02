// Counts what a person does in the form. It only listens: the form gets every key and every tap as always.
import type { Measured } from './run';
import { isWrongIn, type Wish } from './steps';

export type Counted = Pick<Measured, 'keys' | 'taps' | 'wrong' | 'helped'>;
const ONLY_HELD = new Set(['Shift', 'Control', 'Alt', 'AltGraph', 'Meta', 'CapsLock', 'Fn', 'Dead', 'Process', 'Unidentified']);
export const isKey = ({ key }: Pick<KeyboardEvent, 'key'>) => !ONLY_HELD.has(key);

/** `begins` hears the first thing that the person does in here. */
export function countIn(place: HTMLElement, wish: Wish, begins: (at: number) => void) {
  const all: Counted = { keys: 0, taps: 0, wrong: 0, helped: false };
  // A keyboard on the glass of a phone names no key. Then the letter that arrives is the key.
  let named = false;
  let tapped = false;
  const stop = new AbortController();
  const on = <K extends keyof HTMLElementEventMap>(name: K, run: (e: HTMLElementEventMap[K]) => void) =>
    place.addEventListener(name, (e) => { run(e); }, { capture: true, signal: stop.signal });
  const first = (e: Event) => { if (!all.keys && !all.taps) begins(e.timeStamp); };
  on('pointerdown', (e) => { first(e); all.taps++; tapped = true; });
  on('keydown', (e) => { tapped = false; if (!isKey(e)) return; first(e); all.keys++; named = true; });
  on('beforeinput', (e) => { if (!named) { first(e); all.keys++; } named = false; });
  on('input', (e) => {
    const { target } = e;
    if (!(target instanceof HTMLInputElement) || !(e instanceof InputEvent) || !e.inputType.startsWith('insert')) return;
    if (!['insertText', 'insertCompositionText'].includes(e.inputType) || (e.data?.length ?? 0) > 1) { all.helped = true; return; }
    if (e.data && isWrongIn(target.name, target.value, target.selectionStart ?? target.value.length, wish)) all.wrong++;
  });
  // A list of the browser says nothing of the taps inside it, only what was taken.
  on('change', (e) => { if (e.target instanceof HTMLSelectElement && tapped) all.taps++; });
  return { all, stop: () => stop.abort() };
}
