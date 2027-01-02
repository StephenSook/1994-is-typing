// A person at the old keyboard, and the judge. The checker and the book are the real ones, and the old program is a stand-in.
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Checker } from '../../../src/local/checker';
import type { Computers, Seen } from '../../../src/local/computer';
import type { Frame } from '../../../src/local/driver';
import type { Files } from '../../../src/local/pc.worker';
import { approve, BOXES, columnFor } from '../../../src/local/sccv';
import { CARDS } from '../../../src/extras/versus/cards';
import { openHand } from '../../../src/extras/versus/hand';
import { judge, wishFor, type Shop } from '../../../src/extras/versus/shop';
import { book, DAY, edited, oldComputers, parts, program, realChecker, typed } from '../../local/book';

let checker: Checker;
beforeAll(async () => { checker = await realChecker(); });
afterEach(() => { vi.restoreAllMocks(); });
const today = new Date(2026, 11, 31);
const shop = (make: Shop['make'] = () => oldComputers(checker)): Shop => ({ checker, program, book, make });
const values = approve(CARDS[0]!).values!;
/** The files after this entry, as the old program leaves them. */
const after = (change: Record<string, string> = {}): Files => [...program, ...typed(book, '   23', { ...Object.fromEntries(BOXES.map((b) => [b.column, columnFor(b, values[b.key]!)])), ...change })];

it('the customer number of the card is the next free one', () => {
  expect(DAY.start).toBe('20261231');
  expect(wishFor(shop(), CARDS[0]!)).toMatchObject({ number: '23', values: { name: 'SAMPLE, ROSA', postcode: '13010000' } });
});

it('the judge says yes only to the book with this card in it', async () => {
  const wish = wishFor(shop(), CARDS[0]!);
  const good = await judge(shop(), after(), wish, today);
  expect(good).toMatchObject({ right: true, there: true, check: 'accepted', differs: [] });
  expect(good.book).toMatch(/^[0-9a-f]{64}$/);
  expect(await judge(shop(), after({ NOMCLI: 'SAMPLE, ROSI' }), wish, today)).toMatchObject({ right: false, there: true, differs: [{ key: 'name', asked: 'SAMPLE, ROSA', found: 'SAMPLE, ROSI' }] });
  expect(await judge(shop(), [...program, ...book], wish, today)).toMatchObject({ right: false, there: false, check: 'refused: 0 new customers, not 1' });
  expect(await judge(shop(), undefined, wish, today)).toMatchObject({ right: false, there: false });
});
it('the judge says no when something else changed too', async () => {
  const wish = wishFor(shop(), CARDS[0]!);
  for (const files of [parts(after()), edited(after(), '1', { NOMCLI: 'SOMEBODY ELSE' }), after().map(([name, bytes], i): Files[number] => [name, i ? bytes : bytes.slice(1)])]) {
    expect((await judge(shop(), files, wish, today)).right).toBe(false);
  }
});

/** An old computer whose screens the test shows by itself. */
function desk() {
  let seen!: Seen;
  const pressed: number[] = [];
  const all: Computers = {
    make: (s) => { seen = s; return { start: async () => undefined, press: (letter: number) => { pressed.push(letter); }, last: async () => [...program, ...book] } as unknown as ReturnType<Computers['make']>; },
    cut: async () => undefined, end: vi.fn(),
  };
  const look = (cursor: [number, number], ...words: [number, number, string][]): Frame => {
    const cells = new Uint8Array(2000).fill(32);
    for (const [row, col, text] of words) cells.set(Uint8Array.from(text, (c) => c.charCodeAt(0)), row * 80 + col);
    return { mode: 3, cells, colours: cells, cursor };
  };
  const ms = { now: 1000 };
  const hand = openHand(shop(() => all), wishFor(shop(), CARDS[0]!), () => ms.now);
  const show = ({ cells, cursor }: Frame) => { seen.frame({ t: 'frame', cells, colours: cells, cursor: [cursor[0], cursor[1]] }); };
  return { all, hand, pressed, ms, look, show, took: (f: Frame) => { seen.pressed!(f); } };
}
const MENU = [[4, 2], [1, 20, 'S.C.C.V - Controle de Concessionaria'], [4, 2, ' Manutencao']] as const;

it('the clock starts with the first key, and ends at the menu after the yes that saves', async () => {
  const { hand, pressed, ms, look, show, took } = desk();
  await hand.ready;
  const menu = look([4, 2], MENU[1] as never, MENU[2] as never);
  const asks = look([23, 60], [23, 12, 'Os dados estao corretos (S/N)?']);
  show(menu);
  ms.now = 5000;
  hand.press('Enter'); took(menu);
  // Back at the menu without an entry: that is no end.
  show(menu);
  expect(hand.get().phase).toBe('on');
  hand.press('x', true); took(look([9, 22]));
  hand.press('N'); took(asks);
  hand.press('s'); took(asks);
  ms.now = 9500;
  show(menu);
  const { counted, files } = await hand.end;
  expect(counted).toMatchObject({ seconds: 4.5, until: 4.5, keys: 4, taps: 1, wrong: 2, stopped: false });
  expect(files).toHaveLength(program.length + book.length);
  expect(pressed).toEqual([13, 120, 78, 115]);
});
it('a stopped one keeps what was counted, and a key after that goes nowhere', async () => {
  const { hand, pressed, ms, all } = desk();
  await hand.ready;
  expect(hand.press('F13')).toBe(false);
  hand.press('a');
  ms.now = 3000;
  await hand.stop();
  expect(hand.press('b')).toBe(true);
  expect((await hand.end).counted).toMatchObject({ seconds: 2, keys: 1, stopped: true });
  expect(pressed).toEqual([97]);
  expect(all.end).toHaveBeenCalled();
});
