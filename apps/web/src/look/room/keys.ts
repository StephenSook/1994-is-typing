// Which key of the old keyboard makes which letter.
import { PLACES } from './places.ts';

const NAMES = Object.keys(PLACES.things.keys);
const SHIFTED: Record<string, string> = { '!': '1', '@': '2', '#': '3', $: '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', _: '-', '+': '=', '{': '[', '}': ']', '|': '\\', ':': ';', '"': "'", '<': ',', '>': '.', '?': '/' };
const NAMED: Record<string, string> = { ' ': 'Space', '\n': 'Enter', '\r': 'Enter', '\t': 'Tab', '\b': 'Bs', '\u001b': 'Esc', Backspace: 'Bs', Escape: 'Esc', Control: 'Ctrl', CapsLock: 'Caps' };

/** The name of the key for a letter, or for the name of a key. Null when this keyboard has none. */
export function keyFor(letter: string): string | null {
  if (NAMES.includes(letter)) return letter;
  const known = NAMED[letter] ?? SHIFTED[letter];
  if (!known && [...letter].length !== 1) return null;       // a name like ArrowUp is not a letter
  const one = known ?? letter.normalize('NFD').charAt(0).toUpperCase();
  return NAMES.includes(one) ? one : null;
}

/** Its number on the mesh, from 1. art/things.py counts them in the same order. */
export const keyNumber = (name: string): number => NAMES.indexOf(name) + 1;
export const KEY_COUNT = NAMES.length;
