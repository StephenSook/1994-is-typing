// A question about the files, on the real page, the real practice line, the real practice copy and database. Only the old program is a stand-in.
import { act, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { atRest, openNow, type Now } from '../../src/app/now';
import { openPracticeLine } from '../../src/app/practiceLine';
import type { Practise } from '../../src/app/useLine';
import { job, machine, screen, snapshot } from '../../src/draft-assets/recorded';
import { practiceSize } from '../../src/local';
import { openKeep, type Keep } from '../../src/local/keep';
import type { Files } from '../../src/local/pc.worker';
import { runPractice, type Practice } from '../../src/local/practice';
import { Ask } from '../../src/phone/view/Ask';
import { book, edited, oldComputers, program, realChecker, type Person } from '../local/book';
import { plain } from '../look/see';
import { ID, mine, openPage } from './open-page';
import { ripe } from './ripe';
import { loadWords } from '../../src/words';
import { deskWord, twoWords } from '../desk-word';

const user = userEvent.setup();
const button = (name: string) => page.getByRole('button', { name: (x) => plain(x) === name });
const field = (name: string) => page.getByRole('textbox', { name });
const foot = () => document.querySelector<HTMLElement>('.ph-foot')!;
const said = () => plain(foot().textContent!);
const phone = (files: Files) => edited(files, '5', { TELCLI: '(0019)555-0199' });
const once = (work: (files: Files) => Files) => { let left = 1; return (files: Files) => (left-- > 0 ? work(files) : files); };
const few = (ms = 300) => new Promise((done) => { setTimeout(done, ms); });
let n = 0;
const green = () => [...foot().querySelectorAll('.ph-main')].map((b) => plain(b.textContent!));
async function start(person: Person, change: (k: Keep, name: string) => Keep = (k) => k, example = false) {
  vi.spyOn(console, 'warn').mockReturnValue(undefined);
  const name = `page ${n++}`;
  const checker = await realChecker();
  let practice!: Practice;
  const open = (async (options: object) => (practice = await runPractice({ keep: change(await openKeep(name), name), checker, computers: oldComputers(checker, undefined, person), program, book }, { dark: 0, ...options } as Parameters<typeof runPractice>[1]))) as never;
  const practise = vi.fn<Practise>((options) => openPracticeLine({ ...options, open }));
  const off: Partial<Now> = { link: 'off', shop: false };
  const all = await openPage({ now: off, connected: false, on: false, practise });
  if (!example) { await user.type(field('Name'), 'Ann'); await user.type(field('Postcode'), '13010-000'); }
  await user.click(button(`Start practice, ${practiceSize} MB`));
  await waitFor(() => expect(all.store.get()).toMatchObject({ practice: 'open', link: 'open' }));
  if (!example) await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  if (example) {
    // It goes in by itself as soon as there is a picture. The stand-in draws none, so the recorded one is put there.
    const recorded = openNow(atRest(true, [], 0));
    machine(recorded)(snapshot(), screen('main-menu'));
    await act(async () => all.store.set({ page: { ...all.store.get().page!, screen: recorded.get().page!.screen } }));
  }
  return { ...all, name, checker, practice: () => practice };
}

it('control: the question comes up, "Keep it" works, and the entry is saved', async () => {
  const { store } = await start({ before: once(phone) });
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  expect(green()).toEqual(['Keep it']);
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(said()).toContain('Saved in this browser'), { timeout: 4000 });
  expect(store.get().question).toBeUndefined();
  expect(green()).toEqual(['Add another']);
}, 20000);

it.each([['Keep it', 'after'], ['Keep it', 'before'], ['Put it back', 'after']] as const)('the example, work of the desk, then "%s" (%s it was typed): "Your turn" is away while the question is open, and comes back', async (answer, when) => {
  const { store } = await start({ [when]: once(phone) }, undefined, true);
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  expect(said()).not.toContain('Your turn');
  expect(green()).toEqual(['Keep it']);
  await user.click(await ripe(answer));
  await waitFor(() => expect(store.get().question).toBeUndefined());
  await waitFor(() => expect(green()).toEqual(['Your turn']), { timeout: 4000 });
  await user.click(button('Your turn'));
  expect(field('Name')).toBeDefined();
}, 20000);

it('a question under a refused entry has the only green button, and "Change it" stays', async () => {
  const { store, hear } = await openPage({ entries: [mine()] });
  await hear(job(ID, 'refused', { reason: 'strange_screen' }));
  await user.click(document.querySelector<HTMLElement>('.last button')!);
  expect(green()).toEqual(['Change it']);
  await act(async () => store.set({ question: { number: 'one', kept: true, usable: true, under: () => Ask, up: () => undefined } }));
  expect(green()).toEqual(['Keep it']);
  expect(button('Change it')).toBeDefined();
}, 20000);

it('P1 after "Keep it" on an entry that may be there: "It is not there", "Try again"', async () => {
  await start({ after: once(phone) });
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(said()).toContain('Is it there?'), { timeout: 4000 });
  await user.click(await ripe('It is not there'));
  const was = said();
  const reason = 'A customer with the same words is in the book.';
  expect(was).not.toContain(reason);
  await user.click(await ripe('Try again'));
  await waitFor(() => expect(said()).not.toBe(was), { timeout: 4000 });
  // The same question once more. The page says why, and still says where to look.
  expect(said()).toContain('Is it there?');
  expect(said()).toContain(reason);
  // A screen reader hears the title, the reason and the hint, each of them once and in this order, as they stand in the answer.
  const lines = [...document.querySelectorAll('.answer-say p')].map((p) => p.textContent);
  expect(lines).toEqual(['Could not tell', reason, expect.stringContaining('Is it there?')]);
  await waitFor(() => expect(document.querySelector('.ph > [role="status"]')!.textContent).toBe(lines.join('. ')));
}, 20000);

it('files that were found and kept later: "It is not there" has to be said again', async () => {
  let times = 2;
  const { practice, session } = await start({ after: (files) => (times-- > 0 ? edited(files, times ? '5' : '6', { TELCLI: '(0019)555-0199' }) : files) });
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(said()).toContain('Is it there?'), { timeout: 4000 });
  await user.click(await ripe('It is not there'));
  const { id } = session.practice().mine()[0]!;
  const noted = () => session.practice().mine().find((m) => m.id === id)!.noted;
  expect(noted()).toBe('missing');
  await user.click(button('Add another'));
  await user.type(field('Name'), 'Bea'); await user.type(field('Postcode'), '13010-000');
  await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(practice().question()).toBeUndefined());
  await waitFor(() => expect(noted()).toBeUndefined());
}, 20000);

it('P2 another tab saved this very entry while this one found work of the desk: can the page still answer?', async () => {
  let met = false;
  const other = async (name: string) => {
    if (met) return; met = true;
    const checker = await realChecker();
    const second = await runPractice({ keep: await openKeep(name), checker, computers: oldComputers(checker), program, book }, { dark: 0, onEvent: () => undefined });
    await vi.waitFor(() => expect(second.question()).toBeDefined());
    await second.choose('last', second.question()?.number ?? '');
    await vi.waitFor(() => expect(second.stored().size).toBe(1), { timeout: 4000 });
    second.close();
  };
  // The other tab goes on right before the question of this one is written down.
  const { practice } = await start({ after: once(phone) }, (k, name) => ({ ...k, ask: async (...a) => { await other(name); return k.ask(...a); } }));
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 6000 });
  await user.click(await ripe('Put it back'));
  await waitFor(() => button('Add another'), { timeout: 4000 });
  await user.click(button('Add another'));
  await waitFor(() => expect(page.queryByRole('textbox', { name: 'Name' })).not.toBeNull());
  const two = '22222222-2222-4222-8222-222222222222';
  await practice().save({ name: 'Sample, Bea', postcode: '13010000', state: 'SP', group: 'N' }, two);
  await few();
  expect(page.queryByRole('textbox', { name: 'Name' })).not.toBeNull();
}, 30000);

it('P3 twelve more entries while the question waits', async () => {
  const { practice, session: cloud, store } = await start({ after: once(phone) });
  const session = cloud.practice();
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  const id = practice().question()!.id!;
  // As `post` and `send` keep them: on the list of this phone, and taken by the practice copy.
  const first = session.mine()[0]!;
  const Row = { ...first };
  for (let i = 1; i <= 12; i++) { const more = { ...Row, id: crypto.randomUUID(), taken: true }; session.remember(more); await practice().save({ ...more.send }, more.id); }
  store.set({ mine: session.mine() });
  await few();
  const now = store.get();
  const shown = session.mine().find((m) => m.id !== id)!;
  expect(now.question?.up(now, shown, false)).toBe(id);
}, 30000);

it('P5 (Grok 1) the words of a saved entry after the person kept a book without its row', async () => {
  const { customers, shape } = await import('../local/book');
  let left = 1;
  const before = (files: Files): Files => { const old = customers(files); const s = shape(old); if (s.count !== 23 || left-- < 1) return files; const now = old.slice(); now[s.start + 22 * s.size] = 0x2a; return files.map(([f, b]) => [f, b === old ? now : b]); };
  const { practice, store } = await start({ before });
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Saved in this browser'), { timeout: 4000 });
  await user.click(button('Add another'));
  await user.type(field('Name'), 'Bea'); await user.type(field('Postcode'), '13010-000');
  await user.selectOptions(page.getByRole('combobox', { name: 'State' }), 'SP');
  await user.click(button('Save'));
  await waitFor(() => expect(said()).toContain('Put this copy back?'), { timeout: 4000 });
  await user.click(await ripe('Keep it'));
  await waitFor(() => expect(said()).toContain('Saved in this browser'), { timeout: 4000 });
  await user.click(button('Add another'));
  const last = document.querySelector('.last')!;
  const ann = [...last.querySelectorAll('button')].find((b) => /ann/i.test(b.textContent!));
  if (ann) { await user.click(ann); await waitFor(() => expect(said()).not.toContain('Saved in this browser'), { timeout: 4000 }); }
  expect(practice().records().some((r) => r.values.name === 'ANN')).toBe(false);
  expect(said()).not.toContain('Saved in this browser');
  // The window of the line on the desk says the same about it.
  const words = await loadWords('en');
  const gone = store.get().mine.find((m) => /ann/i.test(m.values.name ?? ''))!;
  expect(said()).toContain(plain(deskWord(store.get(), gone.id, words)!));
  expect(twoWords(store.get(), words)).toEqual([]);
}, 30000);
