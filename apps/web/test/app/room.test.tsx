import { act, fireEvent, screen as page, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { atRest, openNow } from '../../src/app/now';
import { sccv } from '../../src/app/programs/sccv';
import { disksOf, lettersTyped, newReceipt, papersOf, powerOf, printed, receiptIds } from '../../src/desk/roomFacts';
import { carry, framed, wayAt } from '../../src/desk/way';
import { job, machine, receiptFor, screen, snapshot } from '../../src/draft-assets/recorded';
import { languages, loadWords } from '../../src/words';
import { ID, maria, mine, openPage } from './open-page';
import { ripe } from './ripe';

const { t } = await loadWords('en');
const other = (n: number) => `5fa9664a-42b8-4e89-b572-3596e1c9ce${n}0`;
const receipt = (id = ID, rev = 2) => ({ ...receiptFor(id, mine().send), rev });
const saved = (id: string, rev: number) => ({ id, kind: 'add', state: 'saved', stateVersion: 5, receipt: receipt(id, rev) }) as const;

function shop() {
  const store = openNow({ ...atRest(true, [], 0), link: 'open' });
  return { now: store.get, say: machine(store) };
}

describe('the room shows only what is true', () => {
  it('one slip on the spike for each entry in the line, until it is done, and never more than it holds', () => {
    const { now, say } = shop();
    expect(papersOf(now())).toBe(0);
    say(snapshot());
    expect(papersOf(now())).toBe(0);
    for (const state of ['waiting', 'typing', 'checking'] as const) { say(job(ID, state)); expect(papersOf(now()), state).toBe(1); }
    say(job(ID, 'saved', { receipt: receipt() }));
    expect(papersOf(now()), 'done, so its slip is gone').toBe(0);
    for (const state of ['refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped'] as const) { const { now: after, say: tell } = shop(); tell(snapshot(), job(ID, 'waiting'), job(ID, state)); expect(papersOf(after()), state).toBe(0); }
    say({ ...snapshot(Array.from({ length: 10 }, (_, i) => ({ id: other(i), kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: i }) as const)), headRev: 10 } as Parameters<typeof say>[0]);
    expect(papersOf(now())).toBe(8);
  });

  it('a receipt of the practice copy is not printed for the shop', () => {
    const { now, say } = shop();
    say(snapshot(), job(ID, 'saved', { receipt: { ...receipt(), place: 'practice' } }));
    expect(now().page!.jobs.get(ID)!.receipt!.place).toBe('practice');
    expect(newReceipt(now(), new Set())).toBeUndefined();
  });

  it('prints the newest receipt that came while the page was open', () => {
    const { now, say } = shop();
    say({ ...snapshot([saved(other(1), 1)]), headRev: 1 } as Parameters<typeof say>[0]);
    const before = receiptIds(now());
    expect(newReceipt(now(), before)).toBeUndefined();
    say(job(ID, 'saved', { receipt: receipt() }));
    expect(newReceipt(now(), before)?.jobId).toBe(ID);
  });

  it('every number on the paper is a number of the receipt, and a check that failed is not printed', () => {
    const lines = printed(receipt(), sccv, t);
    expect(lines).toEqual(['Receipt 2', 'Our check.', 'Not the', "program's bill.", '', 'S.C.C.V.', 'CVBCLIEN.DBF', 'Rows 22 > 23', '', 'Screen matches', '(11/11)', 'File matches', '(11/11)', 'Row count', 'matches', '', '']);
    expect(printed({ ...receipt(), rowsAfter: 22 }, sccv, t)).not.toContain('Row count');
    expect(printed(undefined, sccv, t)).toEqual([]);
  });

  // A window of 1280 or 1440 cuts the paper off at its right side. 15 letters are in the picture at both, measured on it.
  it.each(languages)('every line of the paper is short enough to be seen, and its last line comes out of the printer, in %s', async (lang) => {
    const { t: say } = await loadWords(lang);
    const hidden = { ...receipt(), fields: receipt().fields.map((f, i) => (i ? f : { ...f, shown: undefined, notSeenOnScreen: true })) };
    for (const slip of [receipt(), hidden, { ...receipt(), place: 'practice' }] as Parameters<typeof printed>[0][]) for (const name of ['S.C.C.V.', 'D H Cash Register', 'Konzessionsverwaltungsprogramm']) {
      const lines = printed(slip, { ...sccv, name }, say);
      expect(lines.length).toBeGreaterThan(8);
      expect(lines.filter((line) => [...line].length > 15)).toEqual([]);
      expect(lines.join('').replace(/\s/g, ''), 'no letter is lost').toContain(name.replace(/\s/g, ''));
      expect(lines.slice(-2), 'the printer pushes the last line up into the light').toEqual(['', '']);
    }
  });

  it('a computer that is not there is not a power cut', () => {
    expect([powerOf('on'), powerOf('starting'), powerOf('off'), powerOf('none')]).toEqual([
      { power: 'on', cut: false }, { power: 'starting', cut: false }, { power: 'stopped', cut: true }, { power: 'stopped', cut: false },
    ]);
  });

  it('writes a year on a disk only with its proof', () => {
    expect(disksOf(sccv)).toEqual([{ id: 'sccv', country: 'Brazil', year: '1994' }]);
    expect(disksOf({ ...sccv, year: null, yearProof: '' })).toEqual([]);
  });

  it('presses the keys of the letters that came on the old screen, and none for a whole new screen', () => {
    const { now, say } = shop();
    say(snapshot(), screen('name-key-10'));
    const before = now();
    say(screen('name-key-11'));
    expect(lettersTyped(before, now())).toHaveLength(1);
    expect(lettersTyped(now(), now())).toEqual([]);
  });
});

describe('the way of the form to its place beside the desktop', () => {
  const frame = { width: 1440, height: 900, scale: 1, left: -18, top: -2 };
  const phone = { x: 911, y: 64, width: 354, height: 692, radius: 38 };
  const seat = { x: 1040, y: 60, width: 376, height: 777 };

  it('begins on the phone of the picture, leaves the window with it, and ends in its seat', () => {
    expect(wayAt({ view: 0, phone, frame }, seat)).toBe(phone);
    expect(wayAt({ view: 0.4, phone: { ...phone, x: 1300 }, frame }, seat).x).toBe(1300);
    expect(wayAt({ view: 0.6, phone: { ...phone, x: 1500 }, frame }, seat).x).toBeGreaterThanOrEqual(1440);
    expect(wayAt({ view: 1, phone: null, frame }, seat)).toBe(seat);
  });

  it('comes in from the left when the page is turned', () => {
    expect(wayAt({ view: 0.6, phone: null, frame }, { ...seat, x: 24 }).x).toBeLessThanOrEqual(-seat.width);
  });

  it('puts the page inside the frame on the phone of the picture', () => {
    const own = { x: 1040, y: 60, width: 376, height: 777 };
    expect(carry(own, own)).toBe('translate(0px, 0px) scale(1, 1)');
    expect(framed({ x: 100, y: 100, width: 352, height: 700 }, 376, 352)).toEqual({ x: 88, y: 88, width: 376, height: 724 });
  });
});

describe('the page with its room', () => {
  const size = (width: number, height: number) => act(() => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event('resize')); });
  beforeEach(() => { size(1440, 900); return () => size(1024, 768); });
  const button = (name: string) => page.getByRole('button', { name });
  const layout = () => document.querySelector<HTMLElement>('.desk')!.dataset.layout;

  it('begins in the room: the name, the old screen, the form, four tapes and a button on every thing', async () => {
    await openPage({ standing: true });
    expect(layout()).toBe('room');
    expect(page.getByRole('heading', { level: 1 })).toRead('1994 Is Typing');
    expect(page.getAllByRole('group', { name: 'The old program' })).toHaveLength(1);
    expect(button('Save')).toBeSeen();
    for (const name of ['Sit down', 'Night', 'Sound', 'Power', 'Shop cat', 'Desk lamp', 'Counter bell', 'Disk drawer', 'Order spike', 'Receipt printer']) expect(button(name), name).toBeSeen();
  });

  it('sits down and stands up by button and by key, and the keyboard goes along', async () => {
    await openPage({ standing: true });
    button('Sit down').focus();
    fireEvent.click(button('Sit down'));
    expect(layout()).toBe('flat');
    await vi.waitFor(() => expect(button('Stand up')).toHaveKeyboard());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(layout()).toBe('room');
    fireEvent.keyDown(document.body, { key: 'z' });
    expect(layout()).toBe('flat');
  });

  it('words in the form are kept on the way', async () => {
    await openPage({ standing: true });
    const name = () => page.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    const before = name();
    fireEvent.change(before, { target: { value: 'Ann' } });
    fireEvent.click(button('Sit down'));
    expect(name()).toBe(before);
    expect(name()).toHold('Ann');
  });

  it('the bell writes a whole example into an empty form, and never over the words of a person', async () => {
    await openPage({ standing: true });
    const name = page.getByRole<HTMLInputElement>('textbox', { name: 'Name' });
    fireEvent.change(name, { target: { value: 'Ann' } });
    fireEvent.click(button('Counter bell'));
    // The words of the example come a moment later, so a person can be faster.
    await act(async () => undefined);
    expect(name).toHold('Ann');
    fireEvent.change(name, { target: { value: '' } });
    fireEvent.click(button('Counter bell'));
    await vi.waitFor(() => expect(name.value).not.toBe(''));
  });

  it('the third ring in a row gets an answer, and the clock says the time of the visitor', async () => {
    await openPage({ standing: true });
    const says = () => document.querySelector('.room-says')!.textContent;
    fireEvent.click(button('Counter bell'));
    fireEvent.click(button('Counter bell'));
    expect(says()).toBe('');
    fireEvent.click(button('Counter bell'));
    expect(says()).toBe('Coming!');
    fireEvent.click(button('Wall clock'));
    expect(says()).toContain(new Date().toLocaleDateString('en', { weekday: 'long' }));
  });

  it('on a phone the four strips open the shop files and the proof, and nobody has to sit down', async () => {
    size(390, 844);
    vi.stubGlobal('IntersectionObserver', class { private readonly see: (e: { isIntersecting: boolean }[]) => void; constructor(see: (e: { isIntersecting: boolean }[]) => void) { this.see = see; } observe() { this.see([{ isIntersecting: true }]); } disconnect() { /* nothing to stop */ } });
    try {
      await openPage();
      await waitFor(() => expect(document.querySelector('.under-room .tapes')).not.toBeNull());
      const row = () => [...document.querySelectorAll('.under-room .tapes button')].map((b) => b.textContent);
      expect(row()).toEqual(['Shop files', 'Proof', 'Night', 'Power']);
      for (const [strip, title] of [['Shop files', 'Shop files'], ['Proof', 'Proof']] as const) {
        fireEvent.click([...document.querySelectorAll('.under-room .tapes button')].find((b) => b.textContent === strip)!);
        fireEvent.click(within(page.getByRole('dialog', { name: title })).getByRole('button', { name: 'Close' }));
      }
    } finally { vi.unstubAllGlobals(); }
  });

  it('on the desktop the bell is in the menu', async () => {
    await openPage();
    fireEvent.click(button('Desk'));
    fireEvent.click(page.getByRole('menuitem', { name: 'Counter bell' }));
    await vi.waitFor(() => expect(page.getByRole<HTMLInputElement>('textbox', { name: 'Name' }).value).not.toBe(''));
  });

  it('night is kept for the next visit, and the lamp and the tape say the same', async () => {
    const { session } = await openPage({ standing: true });
    expect(button('Desk lamp').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(button('Desk lamp'));
    expect(button('Night').getAttribute('aria-pressed')).toBe('true');
    expect(button('Desk lamp').getAttribute('aria-pressed')).toBe('false');
    expect(session.setting('night')).toBe('on');
  });

  it('the power strip asks first, and only a computer that runs can be cut off', async () => {
    const { line, hear } = await openPage({ standing: true, on: false });
    expect([button('Power'), button('Power strip')].map((b) => b.hasAttribute('disabled'))).toEqual([true, true]);
    await hear(snapshot(), screen('main-menu'));
    fireEvent.click(button('Power strip'));
    expect(page.getByRole('alertdialog')).toRead('Cut the power?');
    expect(line.cut).not.toHaveBeenCalled();
    fireEvent.click(await ripe('Cut it'));
    await vi.waitFor(() => expect(line.cut).toHaveBeenCalledTimes(1));
  });

  it('says why the glass is dark when there is no old computer', async () => {
    await openPage({ standing: true, on: false, entries: [mine(maria)], now: { link: 'off', shop: false } });
    expect(document.querySelector('.offer h2')).toRead(/not connected/i);
    expect(button('Save'), 'the form still works').toBeSeen();
  });
});
