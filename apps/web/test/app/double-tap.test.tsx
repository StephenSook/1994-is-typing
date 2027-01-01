// A question takes no answer that was meant for the one before it. The real page, practice line, practice copy and database.
import { fireEvent, screen as page, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Now } from '../../src/app/now';
import { openPracticeLine } from '../../src/app/practiceLine';
import type { Practise } from '../../src/app/useLine';
import { practiceSize } from '../../src/local';
import type { Computers } from '../../src/local/computer';
import { openKeep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice, type Practice } from '../../src/local/practice';
import { book, edited, oldComputers, program, realChecker } from '../local/book';
import { plain } from '../look/see';
import { openPage } from './open-page';
import { ripe } from './ripe';

const user = userEvent.setup();
const button = (name: string) => page.getByRole('button', { name: (x) => plain(x) === name });
const field = (name: string) => page.getByRole('textbox', { name });
const said = () => plain(document.querySelector<HTMLElement>('.ph-foot')!.textContent!);
const phone = (key: string) => (files: Files) => edited(files, key, { TELCLI: '(0019)555-0199' });
const few = (ms: number) => act(() => new Promise<void>((done) => { setTimeout(done, ms); }));
let n = 0;

it.each(['Put it back', 'Keep it'])('a double tap on "%s" when a second question is behind the first', async (name) => {
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const checker = await realChecker();
  let practice!: Practice;
  let desk: ((f: Files) => Files) | undefined; let left = 1;
  const own = oldComputers(checker, undefined, { before: (f) => (left-- > 0 ? phone('5')(f) : f) });
  const pcs: Computers = { ...own, cut: async () => { const d = await own.cut(); return d && desk ? desk(d) : d; } };
  const db = `double tap ${n++}`;
  const open = (async (options: object) => (practice = await runPractice({ keep: await openKeep(db), checker, computers: pcs, program, book }, { dark: 0, ...options } as Parameters<typeof runPractice>[1]))) as never;
  const practise = vi.fn<Practise>((options) => openPracticeLine({ ...options, open }));
  const off: Partial<Now> = { link: 'off', shop: false };
  const { store } = await openPage({ now: off, connected: false, on: false, practise });
  await user.type(field('Name'), 'Ann'); await user.type(field('Postcode'), '13010-000');
  await user.click(button(`Start practice, ${practiceSize} MB`));
  await waitFor(() => expect(store.get()).toMatchObject({ practice: 'open', link: 'open' }));
  await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await act(() => practice.cut()); desk = phone('6'); await act(() => practice.cut()); desk = undefined;
  const first = practice.question()!.number;
  fireEvent.click(await ripe(name));
  // However slow this computer is: the second tap comes when the second question stands there.
  await waitFor(() => { expect(practice.question()).toBeDefined(); expect(practice.question()!.number).not.toBe(first); expect(button('Put it back').getAttribute('aria-disabled')).toBe('true'); }, { timeout: 4000 });
  const now = practice.question()?.number;
  const again = button('Put it back');
  again.focus();
  fireEvent.pointerDown(again); fireEvent.click(again);
  await user.keyboard('{Enter}');
  await few(300);
  expect(practice.question()?.number, 'the second tap of a double tap answers nothing').toBe(now);
  expect(document.activeElement).toBe(again);
  // A press that began after it was there to be read does.
  await user.click(await ripe('Put it back'));
  await waitFor(() => expect(practice.question()).toBeUndefined());
}, 30000);

it.each([1, 2])('the desk works at the computer that stands there while the question is open, then "Keep it": %i taps', async (taps) => {
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const checker = await realChecker();
  let practice!: Practice;
  let desk = false; let left = 1;
  const own = oldComputers(checker, undefined, { before: (f) => (left-- > 0 ? phone('5')(f) : f) });
  const pcs: Computers = { ...own, make: (seen) => { const pc = own.make(seen); return { ...pc, last: async () => { const d = await pc.last(); return desk ? phone('6')(d) : d; } }; } };
  const db = `double tap ${n++}`;
  const open = (async (options: object) => (practice = await runPractice({ keep: await openKeep(db), checker, computers: pcs, program, book }, { dark: 0, ...options } as Parameters<typeof runPractice>[1]))) as never;
  const practise = vi.fn<Practise>((options) => openPracticeLine({ ...options, open }));
  const { store } = await openPage({ now: { link: 'off', shop: false }, connected: false, on: false, practise });
  await user.type(field('Name'), 'Ann'); await user.type(field('Postcode'), '13010-000');
  await user.click(button(`Start practice, ${practiceSize} MB`));
  await waitFor(() => expect(store.get()).toMatchObject({ practice: 'open', link: 'open' }));
  await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await act(() => practice.cut()); desk = true;
  const first = practice.question()!.number;
  fireEvent.click(await ripe('Keep it'));
  await waitFor(() => { expect(practice.question()).toBeDefined(); expect(practice.question()!.number).not.toBe(first); expect(document.querySelector('.answer-pair button')).not.toBeNull(); }, { timeout: 4000 });
  desk = false;
  const second = practice.question()?.number;
  const there = document.querySelector<HTMLElement>('.answer-pair button')!; // what stands in the place of "Keep it" now
  if (taps === 2) { fireEvent.pointerDown(there); fireEvent.click(there); }
  await few(500);
  expect(practice.question()?.number, 'the second question waits for an answer of its own').toBe(second);
}, 30000);

it.each(['a double tap', 'one tap, and then a person who did not look'])('the desk worked after our typing, "Keep it" by %s: the entry is in the book once', async (how) => {
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const checker = await realChecker();
  let practice!: Practice; let left = 1;
  const own = oldComputers(checker, undefined, { after: (f) => (left-- > 0 ? phone('5')(f) : f) });
  const db = `double tap ${n++}`;
  const open = (async (options: object) => (practice = await runPractice({ keep: await openKeep(db), checker, computers: own, program, book }, { dark: 0, ...options } as Parameters<typeof runPractice>[1]))) as never;
  const practise = vi.fn<Practise>((options) => openPracticeLine({ ...options, open }));
  const { store } = await openPage({ now: { link: 'off', shop: false }, connected: false, on: false, practise });
  await user.type(field('Name'), 'Ann'); await user.type(field('Postcode'), '13010-000');
  await user.click(button(`Start practice, ${practiceSize} MB`));
  await waitFor(() => expect(store.get()).toMatchObject({ practice: 'open', link: 'open' }));
  await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(said()).toContain('Is it there?'), { timeout: 4000 });
  const times = () => practice.records().filter((r) => r.values.name === 'ANN').length;
  if (how === 'a double tap') {
    await user.click(document.querySelector('.answer-pair button')!); // what stands now where "Keep it" stood
    await few(1500);
    expect(page.queryByRole('button', { name: 'Try again' }), 'the second tap said nothing').toBeNull();
  } else {
    await user.click(await ripe('It is not there'));
    await user.click(await ripe('Try again'));
    await few(800);
  }
  expect(said()).toContain('Is it there?');
  expect(times()).toBe(1);
}, 30000);
