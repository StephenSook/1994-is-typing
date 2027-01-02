// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CARDS, SERIES, turnAt } from '../../../src/extras/versus/cards';
import { fills, isWrong, isWrongIn, placeOf, type Look, type Wish } from '../../../src/extras/versus/steps';
import { approve, BOXES, CODE, TODAY } from '../../../src/local/sccv';

const wish: Wish = { number: '23', values: approve(CARDS[4]!).values! };
const box = (key: string) => BOXES.find((b) => b.key === key)!;
/** A screen with these words at these places, and the cursor where it is said. */
function screen(cursor: [number, number], ...words: [row: number, col: number, text: string][]): Look {
  const cells = new Uint8Array(2000).fill(32);
  for (const [row, col, text] of words) cells.set(Uint8Array.from(text, (c) => c.charCodeAt(0)), row * 80 + col);
  return { cells, cursor };
}
const menu = screen([4, 2], [1, 20, 'S.C.C.V - Controle de Concessionaria'], [4, 2, ' Manutencao']);
const inBox = (key: string, shown = '', at = shown.length) => { const [row, col] = box(key).at; return screen([row, col + at], [row, col, shown]); };
const asks = (words: string) => screen([23, 60], [23, 12, words]);

describe('the cards', () => {
  it('a series has 20 cards, each one once, and half of them go by hand first', () => {
    expect(SERIES.map((t) => t.card).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(SERIES.filter((t) => t.first === 'hand')).toHaveLength(10);
    // Mixed: the cards do not go up, and nobody goes first more than twice in a row.
    expect(SERIES.map((t) => t.card)).not.toEqual(SERIES.map((t) => t.card).sort((a, b) => a - b));
    expect(SERIES.some((t, i) => i > 1 && t.first === SERIES[i - 1]!.first && t.first === SERIES[i - 2]!.first)).toBe(false);
    expect(turnAt(0)).toEqual({ card: 0, first: 'hand' });
    expect(turnAt(21)).toEqual(SERIES[0]);
  });
  it('the old program takes each one, each is invented, and an English keyboard has every letter', () => {
    expect(CARDS).toHaveLength(21);
    for (const card of CARDS) {
      expect(approve(card).problem, card.name).toBeUndefined();
      expect(card.name).toMatch(/^Sample/);
      expect(card.phone).toMatch(/^$|^00\d\d 555-01\d\d$/);
      expect(Object.values(card).join('')).toMatch(/^[ -~]*$/);
      expect(card.postcode).not.toMatch(/^0/);
    }
    expect(new Set(CARDS.map((c) => c.name)).size).toBe(21);
  });
});

describe('where the old program is', () => {
  it.each([
    ['menu', menu], ['code', screen([CODE[0], CODE[1]])], ['today', screen([TODAY[0], TODAY[1]])], ['other', screen([2, 2])],
    ['fresh', asks('Codigo novo. Cadastra (S/N)?')], ['taken', asks('Codigo ja cadastrado')], ['right', asks('Os dados estao corretos (S/N)?')], ['more', asks('Deseja continuar (S/N)?')],
    ['other', asks('Something else')],
  ] as const)('%s', (at, look) => { expect(placeOf(look).at).toBe(at); });
  it('every box', () => { for (const b of BOXES) expect(placeOf(inBox(b.key)).box?.key).toBe(b.key); });
  it('a question that still stands there while the cursor is in a box is over', () => {
    expect(placeOf(screen([9, 22], [23, 12, 'Codigo novo (S/N)?'])).box?.key).toBe('name');
  });
});

describe('a wrong key by hand', () => {
  const wrong = (look: Look, key: string) => isWrong(look, key, wish);
  it('is a letter that is not the next one on the card. Small letters are as good as large ones', () => {
    expect(wrong(inBox('name'), 's')).toBe(false);
    expect(wrong(inBox('name'), 'S')).toBe(false);
    expect(wrong(inBox('name', 'SAMP'), 'l')).toBe(false);
    expect(wrong(inBox('name', 'SAMP'), 'p')).toBe(true);
    // After a letter that stays wrong the next one is counted by its own place.
    expect(wrong(inBox('name', 'SAMX'), 'l')).toBe(false);
  });
  it('is Enter in a box that does not say what the card says', () => {
    expect(wrong(inBox('name', 'SAMPLE, DIOGO DAMASCO'), 'Enter')).toBe(false);
    expect(wrong(inBox('name', 'SAMPLE, DIOGO'), 'Enter')).toBe(true);
    expect(wrong(inBox('city'), 'Enter')).toBe(true);
  });
  it('looks past the marks that the program writes by itself', () => {
    const phone = '(0041)555-0144';
    expect(wrong(inBox('phone', phone.slice(0, 6), 6), '5')).toBe(false);
    expect(wrong(inBox('phone', phone.slice(0, 6), 6), '0')).toBe(true);
    expect(wrong(inBox('postcode', '     -   ', 0), '8')).toBe(false);
    expect(wrong(inBox('birthday', '  /  /  ', 0), 'Enter')).toBe(false);
    expect(wrong(inBox('birthday', '1 /  /  ', 1), 'Enter')).toBe(true);
  });
  it('is the other answer to a question', () => {
    expect(wrong(asks('Codigo novo'), 's')).toBe(false);
    expect(wrong(asks('Codigo novo'), 'n')).toBe(true);
    expect(wrong(asks('ja cadastrado'), 'r')).toBe(false);
    expect(wrong(asks('Os dados estao corretos'), 'N')).toBe(true);
    expect(wrong(asks('Deseja continuar'), 'N')).toBe(false);
  });
  it('the number of the customer, the menu and the date of today', () => {
    const code = (shown: string) => screen([8, 22 + shown.length], [8, 22, shown]);
    expect([wrong(code(''), '2'), wrong(code('2'), '3'), wrong(code('23'), 'Enter')]).toEqual([false, false, false]);
    expect([wrong(code(''), '7'), wrong(code('2'), 'Enter')]).toEqual([true, true]);
    expect([wrong(menu, 'Enter'), wrong(menu, 'x'), wrong(screen([13, 56]), 'Enter'), wrong(screen([13, 56]), '1')]).toEqual([false, true, false, true]);
  });
  it('is never a key that takes something back', () => {
    for (const key of ['Backspace', 'Delete', 'ArrowLeft', 'Escape']) expect(wrong(inBox('name', 'SAMX'), key)).toBe(false);
  });
});

it('a box goes on by itself only when the card fills it', () => {
  expect(BOXES.filter((b) => fills(b, wish)).map((b) => b.key)).toEqual(['postcode', 'state', 'phone', 'rg', 'cic', 'group']);
  expect(BOXES.filter((b) => fills(b, { number: '23', values: approve(CARDS[5]!).values! })).map((b) => b.key)).toEqual(['postcode', 'state', 'phone', 'group']);
});

it('a wrong key in the form is counted in the same way, and a mark is none', () => {
  const wrong = (key: string, value: string) => isWrongIn(key, value, value.length, wish);
  expect([wrong('name', 's'), wrong('name', 'Sample, '), wrong('name', 'Sample, Diogo D')]).toEqual([false, false, false]);
  expect([wrong('name', 'a'), wrong('name', 'Samplr'), wrong('name', 'Sample, Diogo Damascoo')]).toEqual([true, true, true]);
  expect([wrong('phone', '0041 5'), wrong('phone', '(0041)'), wrong('phone', '0041 555-'), wrong('phone', '00415550144')]).toEqual([false, false, false, false]);
  expect(wrong('phone', '0042')).toBe(true);
  expect(wrong('postcode', '80010-')).toBe(false);
});
