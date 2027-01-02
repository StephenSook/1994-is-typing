// A person at the old keyboard, and the judge. The checker and the book are the real ones, and the old program is a stand-in.
import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import type { Checker } from '../../../src/local/checker';
import type { Computers, Seen } from '../../../src/local/computer';
import type { Frame } from '../../../src/local/driver';
import type { Files } from '../../../src/local/pc.worker';
import { approve, BOXES, columnFor, map } from '../../../src/local/sccv';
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
it('a run over midnight counts, with the day on which it began or the day on which it ended, and no other', async () => {
  const wish = wishFor(shop(), CARDS[0]!);
  const [began, ended] = [new Date(2026, 11, 31, 23, 58), new Date(2027, 0, 1, 0, 3)];
  /** The record with this day, in a file that the program wrote on that day. */
  const left = (record: string, file = record): Files => edited(after(), '23', { DATCLI: record }).map(([name, bytes]): Files[number] => {
    if (name !== map.file) return [name, bytes];
    const now = bytes.slice(); now.set([2, 4, 6].map((at) => Number(file.slice(at, at + 2))), 1);
    return [name, now];
  });
  const says = async (files: Files, last = ended) => (await judge(shop(), files, wish, began, last)).check;
  // The form was opened before midnight and saved after it, or all of it was after midnight.
  expect([await says(left('20261231')), await says(left('20261231', '20270101')), await says(left('20270101'))]).toEqual(['accepted', 'accepted', 'accepted']);
  expect(await says(left('20270102'))).toMatch(/^refused/);
  expect(await says(left('20261230'))).toMatch(/^refused/);
  expect(await says(left('20270101'), began)).toMatch(/^refused/);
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
    cut: async () => undefined, end: vi.fn(), hold: () => undefined,
  };
  const look = (cursor: [number, number], ...words: [number, number, string][]): Frame => {
    const cells = new Uint8Array(2000).fill(32);
    for (const [row, col, text] of [[7, 30, 'Manutencao    de    Clientes'] as const, ...words]) cells.set(Uint8Array.from(text, (c) => c.charCodeAt(0)), row * 80 + col);
    return { mode: 3, cells, colours: cells, cursor };
  };
  const ms = { now: 1000, seen: true };
  const hand = openHand(shop(() => all), () => ms.now, () => ms.seen);
  const show = ({ cells, cursor }: Frame) => { seen.frame({ t: 'frame', cells, colours: cells, cursor: [cursor[0], cursor[1]] }); };
  return { all, hand, pressed, ms, look, show, took: (f: Frame) => { seen.pressed!(f); } };
}
const MENU = [[4, 2], [1, 20, 'S.C.C.V - Controle de Concessionaria'], [4, 2, ' Manutencao']] as const;

it('the clock starts when the menu is there. The time of the person ends with the yes that saves, and the other one at the menu', async () => {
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
  hand.press('x'); took(look([9, 22]));
  // The boxes do not say what the card says, so this No is right.
  hand.press('N'); took(asks);
  ms.now = 9000;
  hand.press('s'); took(asks);
  // The way back to the menu is a key too, and no time of the person any more.
  ms.now = 9300;
  expect(hand.seconds()).toBe(8);
  ms.now = 9500;
  show(menu);
  const { counted, files } = await hand.end;
  expect(counted).toMatchObject({ seconds: 8, until: 8.5, stopped: false });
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
  expect((await hand.end).counted).toMatchObject({ seconds: 2, help: 0, stopped: true });
  expect((await hand.end).counted).not.toHaveProperty('until');
  expect(pressed).toEqual([97]);
  expect(all.end).toHaveBeenCalled();
});

it('the next key is shown for one place, and each time that somebody asks is counted once', async () => {
  const { hand, look, show } = desk();
  const menu = look([4, 2], MENU[1] as never, MENU[2] as never);
  hand.help();
  await hand.ready;
  show(menu);
  expect(hand.get()).toMatchObject({ hint: false, counted: { help: 0 } });
  hand.help(); hand.help(); show(menu);
  expect(hand.get()).toMatchObject({ hint: true, counted: { help: 1 } });
  show(look([9, 22]));
  expect(hand.get().hint).toBe(false);
  hand.help(); show(look([9, 25]));
  expect(hand.get()).toMatchObject({ hint: true, counted: { help: 2 } });
  show(look([10, 22]));
  expect(hand.get().hint).toBe(false);
  await hand.stop();
  expect((await hand.end).counted.help).toBe(2);
});

it('the clock waits until the page is seen, and a page that is hidden later is marked', async () => {
  const { hand, ms } = desk();
  ms.seen = false;
  hand.looked();
  await hand.ready;
  ms.now = 9000;
  expect([hand.get().phase, hand.seconds()]).toEqual(['on', 0]);
  ms.seen = true; hand.looked();
  ms.now = 10000;
  expect(hand.seconds()).toBe(1);
  // Going back and forth does not start it again.
  ms.seen = false; hand.looked(); ms.seen = true; hand.looked();
  ms.now = 12000;
  await hand.stop();
  expect((await hand.end).counted).toMatchObject({ seconds: 3, away: true });
  const other = desk();
  await other.hand.ready;
  other.hand.looked();
  await other.hand.stop();
  expect((await other.hand.end).counted.away).toBe(false);
});
