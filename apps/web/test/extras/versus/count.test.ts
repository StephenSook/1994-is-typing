import { afterEach, describe, expect, it } from 'vitest';
import { countIn, entered } from '../../../src/extras/versus/count';

afterEach(() => { document.body.innerHTML = ''; });
/** hand: a box that is empty again after each letter, as the one that sends to the old program. form: a box that keeps its words. */
function open(way: 'hand' | 'form' = 'form') {
  document.body.innerHTML = '<div><input name="name"><select name="state"><option>SP</option></select><textarea></textarea><button type="button">Enter</button></div>';
  const place = document.querySelector('div')!;
  const input = document.querySelector('input')!;
  const count = countIn(place);
  const fire = (on: Element, e: Event) => on.dispatchEvent(e);
  const becomes = (value: string, inputType = 'insertText', on: HTMLInputElement | HTMLTextAreaElement = input) => {
    fire(on, new InputEvent('beforeinput', { inputType, bubbles: true }));
    on.value = value;
    fire(on, new InputEvent('input', { inputType, bubbles: true }));
    if (way === 'hand') on.value = '';
  };
  const arrives = (data: string, inputType = 'insertText') => { becomes(input.value + data, inputType); };
  const down = (name: string) => fire(input, new KeyboardEvent('keydown', { key: name, bubbles: true }));
  const key = (name: string) => { down(name); if (name.length === 1) arrives(name); if (name === 'Backspace' && input.value) becomes(input.value.slice(0, -1), 'deleteContentBackward'); };
  return { ...count, input, fire, arrives, becomes, down, key };
}

describe('the same mistakes on both sides are the same number', () => {
  const both = (play: (on: ReturnType<typeof open>) => void) => (['hand', 'form'] as const).map((way) => { const on = open(way); play(on); on.stop(); return on.all; });
  it.each<[string, (on: ReturnType<typeof open>) => void, number]>([
    ['a wrong letter that stays, and Enter out of the box', (on) => { for (const k of ['S', 'A', 'M', 'X', 'L', 'E', 'Enter']) on.key(k); }, 7],
    ['a letter that is taken back', (on) => { for (const k of ['S', 'a', 'x', 'Backspace', 'm']) on.key(k); }, 5],
    ['a capital letter, and Shift held for a while', (on) => { on.down('Shift'); on.down('Shift'); on.key('S'); }, 1],
    ['an accent in one key', (on) => { on.key('\u00e3'); }, 1],
    ['an accent out of its mark and a letter', (on) => { on.down('Dead'); on.becomes(`${on.input.value}\u00b4`, 'insertCompositionText'); on.down('e'); on.becomes(on.input.value.replace('\u00b4', '') + '\u00e9', 'insertCompositionText'); }, 2],
    ['a keyboard on the glass', (on) => { for (const letter of 'San') { on.down('Unidentified'); on.arrives(letter, 'insertCompositionText'); } }, 3],
    ['Enter, and then a letter from the glass', (on) => { on.key('Enter'); on.down('Unidentified'); on.arrives('s', 'insertCompositionText'); }, 2],
  ])('%s', (_, play, keys) => { expect(both(play)).toEqual([{ keys, taps: 0, helped: false }, { keys, taps: 0, helped: false }]); });
});
it('how many letters are new', () => {
  expect([entered('', 'S'), entered('Sa', 'San'), entered('San', 'Sxan'), entered('aa', 'aaa'), entered('San', 'Sa'), entered('Smaple', 'Sample'), entered('a\u00b4', 'a\u00e9')]).toEqual([1, 1, 1, 1, 0, 2, 1]);
});
it('a letter that a keyboard on the glass takes away is a key, and one over the same letter too', () => {
  const on = open();
  on.arrives('S'); on.arrives('x');
  on.down('Unidentified'); on.becomes('S', 'insertCompositionText');
  expect(on.all.keys).toBe(3);
  on.becomes('S');
  expect(on.all.keys).toBe(4);
});
it('words that nobody typed are marked', () => {
  const pasted = open();
  pasted.arrives('Sample, Rosa', 'insertFromPaste');
  expect(pasted.all).toMatchObject({ keys: 12, helped: true });
  const guessed = open();
  guessed.arrives('Sample', 'insertReplacementText');
  expect(guessed.all.helped).toBe(true);
  const word = open();
  word.arrives('Sample', 'insertCompositionText');
  expect(word.all.helped).toBe(true);
});
it('the box for a whole message fills the others, so one letter in it is help', () => {
  const on = open();
  on.becomes('N', 'insertText', document.querySelector('textarea')!);
  expect(on.all).toEqual({ keys: 1, taps: 0, helped: true });
});
it('a tap counts as a tap and no key, and so does what is taken out of a list after it', () => {
  const { all, fire } = open();
  const list = document.querySelector('select')!;
  fire(document.querySelector('button')!, new MouseEvent('pointerdown', { bubbles: true }));
  fire(list, new MouseEvent('pointerdown', { bubbles: true }));
  fire(list, new Event('change', { bubbles: true }));
  expect(all).toEqual({ keys: 0, taps: 3, helped: false });
});
it('hears nothing after the end', () => {
  const { all, stop, key } = open();
  stop(); key('S');
  expect(all.keys).toBe(0);
});
