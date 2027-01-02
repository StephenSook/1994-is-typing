import { afterEach, expect, it } from 'vitest';
import { CARDS } from '../../../src/extras/versus/cards';
import { countIn } from '../../../src/extras/versus/count';
import { approve } from '../../../src/local/sccv';

const wish = { number: '23', values: approve(CARDS[0]!).values! };
afterEach(() => { document.body.innerHTML = ''; });
function open() {
  document.body.innerHTML = '<div><input name="name"><select name="state"><option>SP</option></select></div>';
  const place = document.querySelector('div')!;
  const input = document.querySelector('input')!;
  const begun: number[] = [];
  const count = countIn(place, wish, (at) => { begun.push(at); });
  const fire = (on: Element, e: Event) => on.dispatchEvent(e);
  const arrives = (data: string, inputType = 'insertText') => {
    fire(input, new InputEvent('beforeinput', { data, inputType, bubbles: true }));
    input.value = inputType.startsWith('delete') ? input.value.slice(0, -1) : input.value + data;
    fire(input, new InputEvent('input', { data, inputType, bubbles: true }));
  };
  const key = (name: string, data = name.length === 1 ? name : undefined) => { fire(input, new KeyboardEvent('keydown', { key: name, bubbles: true })); if (data) arrives(data); };
  return { ...count, input, begun, fire, arrives, key };
}

it('counts a key once, a wrong one too, and Enter and Backspace as keys. Shift alone is none', () => {
  const { all, key, arrives, fire, input, begun } = open();
  fire(input, new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
  expect(begun).toHaveLength(0);
  key('S'); key('a'); key('x');
  fire(input, new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true })); arrives('', 'deleteContentBackward');
  key('m'); key('Enter');
  expect(all).toEqual({ keys: 6, taps: 0, wrong: 1, helped: false });
  expect(begun).toHaveLength(1);
});
it('a keyboard on the glass names no key, and each letter that arrives is counted', () => {
  const { all, arrives, fire, input } = open();
  for (const letter of 'San') { fire(input, new KeyboardEvent('keydown', { key: 'Unidentified', bubbles: true })); arrives(letter); }
  expect(all).toMatchObject({ keys: 3, wrong: 1, helped: false });
});
it('words that nobody typed are marked, and not called typed right', () => {
  const pasted = open();
  pasted.arrives('Sample, Rosa', 'insertFromPaste');
  expect(pasted.all).toMatchObject({ keys: 1, helped: true });
  const guessed = open();
  guessed.arrives('Sample', 'insertReplacementText');
  expect(guessed.all.helped).toBe(true);
});
it('a tap counts, and so does what is taken out of a list after it', () => {
  const { all, fire, begun } = open();
  const list = document.querySelector('select')!;
  fire(list, new MouseEvent('pointerdown', { bubbles: true }));
  fire(list, new Event('change', { bubbles: true }));
  expect(all.taps).toBe(2);
  expect(begun).toHaveLength(1);
});
it('hears nothing after the end', () => {
  const { all, stop, key } = open();
  stop(); key('S');
  expect(all.keys).toBe(0);
});
