// The page with a reader that the test answers for, so a test decides what was found and when the answer comes.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Finding } from '../../src/extras/fit/verdict';
import { Page } from '../../src/setup/Page';
import { WALK } from '../../src/setup/shop';
import { LISTED } from '../../src/setup/folder';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';
import { fake, FakeWorker, folderWith, start, whole, type Asked } from './fake-reader';

beforeEach(() => { start(); vi.stubGlobal('Worker', FakeWorker); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

/** With a false clock no time passes here. */
const settle = () => act(async () => { if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0); else await new Promise((done) => setTimeout(done)); });
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** Puts one file into a picker. Gives back the question to the reader, still open. */
const put = async (which: 0 | 1, name: string, size = 1): Promise<Asked | undefined> => {
  const input = document.querySelectorAll<HTMLInputElement>('input[type=file]')[which]!;
  const file = Object.defineProperty(new File(['x'], name), 'size', { value: size });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  const before = fake.asked.length;
  fireEvent.change(input);
  await settle();
  // A new worker may first have got an older question again.
  return fake.asked.slice(before).findLast((q) => q.kind === (which ? 'screen' : 'folder'));
};
const tell = async (asked: Asked | undefined, a: object) => { asked!.answer(a); await settle(); };
/** When another question was stopped, a new worker got this one again. */
const now = (asked?: Asked) => fake.asked.findLast((q) => q.kind === asked!.kind && q.name === asked!.name);
const give = async (which: 0 | 1, name: string, found: Finding[]) => { await tell(await put(which, name), which ? { found } : folderWith(found)); };
const ERROR: Finding[] = [{ point: 'screen', when: 'seen' }, { point: 'screen', when: 'error', values: { what: 'Runtime error 200' } }];
const MENU: Finding[] = [{ point: 'screen', when: 'seen' }];
/** A trouble on a screen that stops nothing. */
const LITTLE: Finding[] = [...MENU, { point: 'memory', when: 'said' }];
const little = () => rows('memory').filter((r) => r.includes('too little memory')).length;
/** Nothing at all, as long as nobody has examined the folder. */
const verdict = () => document.querySelector('.verdict')?.textContent;
const rows = (point: string) => [...document.querySelectorAll(`.grid [data-point="${point}"]`)].map((p) => p.textContent ?? '');
const choose = (point: string, value: string) => { fireEvent.click(document.querySelector(`.questions [data-point="${point}"] input[value="${value}"]`)!); };
const answer = () => {
  for (const [point, value] of Object.entries({ screen: 'letters', key: 'no', pcs: 'one', own: 'bought', job: 'add', years: 'no' })) choose(point, value);
  fireEvent.change(screen.getByLabelText('Which language do you type into it?'), { target: { value: 'pt' } });
};
const maker = () => screen.getByLabelText<HTMLInputElement>('Maker of the program');
const owner = () => {
  fireEvent.change(maker(), { target: { value: 'Sample Software' } });
  fireEvent.change(screen.getByLabelText('Country of the shop'), { target: { value: 'BR' } });
  fireEvent.change(screen.getByLabelText('Drive letter it lived on'), { target: { value: 'C' } });
};
/** Without the two signs that stand around a word from outside. */
const words = (at: string) => document.querySelector(at)!.textContent!.replace(/[\u2068\u2069]/g, '');
const step = () => words('.step');
const show = () => render(<Page words={say('en', en)} />);
const ONLY = 'Only a try can tell';
const STOPS = 'This stops it';
const missing = () => words('.missing');
const ALL = /^Still missing: .*Screens, Hardware key, Computers, Licence, The job, Years, and Language/;

/** Nothing that was said or shown before is left. */
const empty = () => { expect(missing()).toMatch(ALL); expect(little()).toBe(0); expect(rows('screen')).toEqual([]); expect(maker().value).toBe(''); expect(document.querySelectorAll('.questions :checked:not(option)')).toHaveLength(0); };
it('a folder that fails takes the answers and the late screen with it, in both orders', async () => {
  for (const late of ['before', 'after']) {
    show();
    const a = await put(0, 'SHOP1');
    answer();
    owner();
    const shot = await put(1, 'MENU.TXT');
    await tell(now(a), { problem: 'cannotRead' });
    expect(document.querySelector('.said')!.textContent).toContain('could not be read');
    empty();
    const b = await put(0, 'SHOP2');
    if (late === 'before') await tell(now(shot), { found: LITTLE });
    await tell(now(b), folderWith(whole));
    if (late === 'after') await tell(now(shot), { found: LITTLE });
    // The one before it, whose worker is gone.
    await tell(shot, { found: LITTLE });
    await tell(a, folderWith([...whole, { point: 'serial', when: 'seen', values: { what: 'LATE' } }]));
    empty();
    expect(rows('system').join()).toContain('A.EXE');
    expect(rows('serial')).toEqual([]);
    cleanup();
  }
});
const CLEARED = 'Your earlier entries were cleared.';
const aloud = () => [...document.querySelectorAll('.drop [role="status"]')].map((e) => e.textContent).join();
it('polish c: what was said before the first folder stays, and what goes later is told', async () => {
  show();
  answer();
  owner();
  await give(1, 'MENU.TXT', LITTLE);
  const late = await put(1, 'LATE.TXT');
  await give(0, 'SHOP1', whole);
  expect([maker().value, document.querySelectorAll('.questions input:checked').length, document.querySelector('.missing')]).toEqual(['Sample Software', 6, null]);
  expect(aloud()).not.toContain(CLEARED);
  await tell(late, { found: LITTLE });
  expect(little()).toBe(1);
  await give(0, 'SHOP2', whole);
  empty();
  expect(aloud()).toContain(CLEARED);
  // Nothing was there to clear this time.
  await give(0, 'SHOP3', whole);
  expect(aloud()).not.toContain(CLEARED);
  // A folder that fails takes them too, and the line does not go with the next word of the page.
  choose('own', 'free');
  const broken = await put(0, 'SHOP4');
  expect(aloud()).toContain(CLEARED);
  await tell(broken, { problem: 'cannotRead' });
  expect(aloud()).toContain(CLEARED);
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(aloud()).toBe(',');
});
it('H5: the time limit of a screen that was let go does not touch the next one', async () => {
  vi.useFakeTimers();
  show();
  const a = await put(0, 'A');
  await pass(10);
  await put(1, 'A.TXT');
  await pass(90);
  await tell(a, { problem: 'cannotRead' });
  await pass(59_800);
  await tell(await put(0, 'B'), folderWith(whole));
  const shot = await put(1, 'B.TXT');
  await pass(111);
  await tell(shot, { found: ERROR });
  expect(aloud()).toContain('B.TXT');
  expect(aloud()).not.toContain('Our reader did not start');
  expect(rows('screen').join()).toContain('Runtime error 200');
});
it('a folder that the browser never finishes to list is given up and named, and what comes later is dropped', async () => {
  show();
  vi.useFakeTimers();
  try {
    let give: (e: object[]) => void = () => { /* set below */ };
    const entry = { isFile: false, isDirectory: true, fullPath: '/SHOP', createReader: () => ({ readEntries: (done: (e: object[]) => void) => { give = done; } }) };
    fireEvent.drop(document.querySelector('.drop')!, { dataTransfer: { items: [{ webkitGetAsEntry: () => entry }], files: [] } });
    await act(() => vi.advanceTimersByTimeAsync(LISTED - 1));
    expect(words('.note')).toBe('Reading...');
    expect(fake.asked).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(1));
    // The reader gets the name of the folder, and so the sheet can say which one it was.
    expect(fake.asked.map((a) => a.name)).toEqual(['/SHOP']);
    await act(async () => { give([]); await vi.advanceTimersByTimeAsync(WALK); });
    expect(fake.asked).toHaveLength(1);
  } finally { vi.useRealTimers(); }
});
it('the number of files counts files, and not a folder that was not listed to its end', async () => {
  show();
  const file = (name: string) => ({ isFile: true, isDirectory: false, fullPath: `/SHOP/${name}`, file: (done: (f: File) => void) => { done(new File(['x'], name)); } });
  const shut = { isFile: false, isDirectory: true, fullPath: '/SHOP/OLD', createReader: () => ({ readEntries: (_: unknown, fail: (e: Error) => void) => { fail(new Error('locked')); } }) };
  const lists: object[][] = [[file('A.EXE'), file('B.DBF'), shut], []];
  const entry = { isFile: false, isDirectory: true, fullPath: '/SHOP', createReader: () => ({ readEntries: (done: (e: object[]) => void) => { done(lists.shift()!); } }) };
  fireEvent.drop(document.querySelector('.drop')!, { dataTransfer: { items: [{ webkitGetAsEntry: () => entry }], files: [] } });
  await settle();
  await tell(fake.asked[0], { examined: { ...folderWith(whole).examined, n: 3 } });
  expect(words('.said')).toContain('SHOP: 2 files');
});
it('a screen that cannot be read is said on the sheet', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  await give(1, 'ERROR.TXT', ERROR);
  expect(verdict()).toBe(ONLY);
  expect(rows('screen').join()).toContain('Runtime error 200');
  await tell(await put(1, 'WORSE.TXT'), { problem: 'notText' });
  expect(verdict()).toBe(ONLY);
  expect(rows('screen').join()).toContain('could not be read');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(rows('screen').join()).not.toContain('could not be read');
});
it('opens its reader with the page, and no second one because of a file', async () => {
  show();
  await settle();
  expect(fake.made).toBe(1);
  await give(0, 'SHOP1', whole);
  await put(0, 'BIG', 20_000_001);
  await give(0, 'SHOP2', whole);
  await give(1, 'MENU.TXT', MENU);
  expect(fake.made).toBe(1);
  // Only a person who stops it in the middle of its work makes it start again.
  await put(0, 'SHOP3');
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(fake).toMatchObject({ made: 2, ended: 1 });
});
it('another folder takes everything of the first shop with it', async () => {
  show();
  await give(0, 'SHOP1', whole);
  await give(1, 'MENU.TXT', LITTLE);
  answer();
  owner();
  await give(0, 'SHOP2', whole);
  empty();
  expect(screen.getByLabelText<HTMLSelectElement>('Country of the shop').value).toBe('');
});
it('one button empties the page, and is not there when the page is empty', async () => {
  show();
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  await give(0, 'SHOP1', whole);
  answer();
  owner();
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(missing()).toMatch(ALL);
  expect(document.querySelector('.said')!.textContent).toBe('');
  expect(document.querySelectorAll(':checked:not(option)')).toHaveLength(0);
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  expect(document.activeElement?.tagName).toBe('H1');
});
it('a finding goes when its source goes, and never stays behind with an old file name', async () => {
  const fault = vi.spyOn(console, 'error');
  show();
  await give(0, 'SHOP1', [...whole, { point: 'key', when: 'seen', values: { what: 'HASPDOS.SYS' } }]);
  await give(1, 'ERROR.TXT', [...MENU, { point: 'key', when: 'seen', values: { what: 'DONGLE' } }]);
  expect(rows('key').join()).toMatch(/HASPDOS\.SYS.*DONGLE/);
  choose('key', 'yes');
  choose('key', 'no');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(rows('key').join()).toContain('HASPDOS.SYS');
  expect(rows('key').join()).not.toContain('DONGLE');
  // The folder is the program, so everything goes with it.
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  empty();
  expect(rows('key')).toEqual([]);
  expect(fault.mock.calls.flat().join()).not.toMatch(/same key/);
});
it('says that a file is still being read, under the same headline', async () => {
  show();
  await give(0, 'SHOP1', whole);
  const later = await put(1, 'MENU.TXT');
  expect([verdict(), words('.note')]).toEqual([ONLY, 'Reading...']);
  await tell(later, { found: MENU });
  expect(verdict()).toBe(ONLY);
  expect(document.querySelector('.note')).toBeNull();
});
it('the part for the owner tells only which answers are missing', async () => {
  show();
  expect(step()).toMatch(/^Still missing: Your program's folder, Maker/);
  await give(0, 'SHOP1', whole);
  owner();
  expect(step()).toBe('Still missing: Licence, Language, and Computers');
  answer();
  expect(step()).toBe('No answer is missing here. The upload is not open yet, so nothing was sent.');
  choose('own', 'rent');
  expect(step()).toBe('This stops here. This program will not be uploaded.');
});
it('asks which program they start when there are more, and another choice is another program', async () => {
  show();
  const windows: Finding[] = [{ point: 'system', when: 'windows', values: { what: 'B.EXE' } }];
  await tell(await put(0, 'SHOP1'), { examined: { n: 1, programs: [{ path: 'A.EXE', kind: 'dos', found: whole }, { path: 'X/B.EXE', kind: 'windows', found: windows }], rest: [{ point: 'system', when: 'pick', values: { n: 2 } }] } });
  const which = screen.getByLabelText<HTMLSelectElement>('Which program do you start?');
  expect(which.value).toBe('');
  expect([...which.options].map((o) => o.textContent)).toEqual(['Choose', 'A.EXE', '\u2068X/B.EXE\u2069 (Windows)']);
  expect(rows('system').join()).toContain('This folder has 2 programs.');
  answer();
  owner();
  // No other program was chosen before, so this one takes nothing.
  fireEvent.change(which, { target: { value: 'A.EXE' } });
  expect(maker().value).toBe('Sample Software');
  const shot = await put(1, 'MENU.TXT');
  fireEvent.change(which, { target: { value: 'X/B.EXE' } });
  expect(verdict()).toBe(STOPS);
  await tell(shot, { found: LITTLE });
  expect(little()).toBe(0);
  fireEvent.change(which, { target: { value: 'A.EXE' } });
  expect(verdict()).toBe(ONLY);
  empty();
  expect(document.querySelector('.said')!.textContent).toContain('SHOP1');
});
it('what we did not check stands with every answer, in the one piece that is read aloud', async () => {
  show();
  const list = ['If all files are there.', 'If the tables belong to this program.', 'If the program starts.', 'If its indexes fit its tables.'];
  const aloud = () => { const at = document.querySelector('.sheet [role="status"]')!; return [...at.querySelectorAll('p, h3, .never li')].map((e) => e.textContent); };
  const all = [ONLY, 'The next step is a try with a copy.', 'What we did not check', ...list];
  expect(aloud()).toEqual(all);
  await give(0, 'SHOP1', whole);
  answer();
  expect(aloud()).toEqual(all);
  choose('key', 'yes');
  expect(aloud()).toEqual([STOPS, expect.stringContaining('It will not start without its key'), 'What we did not check', ...list]);
});
it('every link says what is behind it, and stands once in each part', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.grid a')];
  expect(links.length).toBeGreaterThan(4);
  for (const link of links) expect(link.textContent, link.href).toBe(link.href.includes('/docs/spikes/') ? 'how we tested this' : 'our notes on this');
  const parts = [...document.querySelectorAll('[data-mark]')].map((part) => [...part.querySelectorAll('a')].map((a) => a.href));
  expect(parts.length).toBeGreaterThan(1);
  for (const part of parts) expect(part).toEqual([...new Set(part)]);
});
/** A dropped folder with these files. A folder that is chosen and empty gives the browser nothing to tell. */
const dropFolder = async (...names: string[]) => {
  const files = names.map((name) => ({ isFile: true, isDirectory: false, fullPath: `/SHOP/${name}`, file: (done: (f: File) => void) => { done(new File(['x'], name)); } }));
  const entry = { isFile: false, isDirectory: true, fullPath: '/SHOP', createReader: () => { const parts = [files, []]; return { readEntries: (done: (e: object[]) => void) => { done(parts.shift() ?? []); } }; } };
  const before = fake.asked.length;
  fireEvent.drop(document.querySelector('.drop')!, { dataTransfer: { items: [{ webkitGetAsEntry: () => entry }], files: [] } });
  await settle();
  return fake.asked[before];
};
const NONE = { n: 2, programs: [], rest: [{ point: 'system', when: 'none', values: { n: 0 } }] };
it.each<[what: string, names: string[], answer: object | 'dies' | undefined, why: RegExp]>([
  ['an empty folder', [], undefined, /There is nothing in this folder\./],
  ['a folder with only hidden files', ['.DS_Store', 'THUMBS.DB'], { examined: NONE }, /We did not find a DOS program that we can start\./],
  ['a folder with files but no program', ['A.DBF', 'B.DBF'], { examined: NONE }, /We did not find a DOS program that we can start\./],
  ['files that cannot be opened', ['A.EXE', 'A.DBF'], { problem: 'cannotRead' }, /These files could not be read\./],
  ['a worker that ends before it read all files', ['A.EXE', 'A.DBF'], 'dies', /Our reader did not start\./],
  ['a worker that read fewer files than there are', ['A.EXE', 'A.DBF'], folderWith(whole), /These files could not be read\./],
  ['an answer that names no program', ['A.EXE'], { examined: { n: 1, programs: [{ path: 'A.EXE', kind: 'dos', found: [] }], rest: [] } }, /Only a try can tell/],
])('nothing examined gets no answer, only the reason, where the answer stands: %s', async (_, names, reply, why) => {
  show();
  const asked = await dropFolder(...names);
  expect(!!asked).toBe(names.length > 0);
  if (reply === 'dies') { asked!.die(); await settle(); } else if (reply) await tell(asked, reply);
  const examined = typeof reply === 'object' && 'examined' in reply && (reply.examined as { n: number }).n === names.length;
  expect(verdict()).toBe(examined ? ONLY : undefined);
  expect(words(examined ? '.sheet' : '.sheet [role=status]')).toMatch(why);
  if (reply === 'dies') return;
  await tell(await dropFolder('A.EXE'), folderWith(whole));
  answer();
  expect(verdict()).toBe(ONLY);
});
it('M2: after a folder that failed, an answer that stops the program is shown beside the reason, and the folder can be taken out', async () => {
  show();
  owner();
  await tell(await put(0, 'SHOP1'), { problem: 'cannotRead' });
  owner();
  answer();
  const why = 'These files could not be read.';
  expect([verdict(), words('.sheet .note')]).toEqual([undefined, expect.stringContaining(why)]);
  choose('screen', 'pictures');
  expect([verdict(), words('.sheet .note')]).toEqual([STOPS, expect.stringContaining(why)]);
  expect(words('.sheet [role=status] [data-mark="stops"]')).toContain('Pictures');
  expect(step()).toBe('This stops here. This program will not be uploaded.');
  choose('screen', 'letters');
  expect([verdict(), words('.sheet .note')]).toEqual([undefined, expect.stringContaining(why)]);
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  expect(document.querySelector('.problem')).toBeNull();
  expect(words('.sheet')).not.toContain(why);
});
it('M2: while a folder is being read, an answer that stops the program is not held back', async () => {
  show();
  await put(0, 'SHOP1');
  choose('screen', 'pictures');
  expect([verdict(), words('.sheet .note')]).toEqual([STOPS, 'Reading...']);
});
it('says so when the worker does not start', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  show();
  await put(0, 'SHOP1');
  expect(words('.said')).toMatch(/^Our reader did not start\. Load this page again/);
});
it('offers UTC, also after another zone was chosen', () => {
  show();
  const zone = screen.getByLabelText<HTMLSelectElement>('Time zone of the shop');
  fireEvent.change(zone, { target: { value: 'America/Sao_Paulo' } });
  fireEvent.change(zone, { target: { value: 'UTC' } });
  expect(zone.value).toBe('UTC');
});
it('the sheet names the answer that was given, under what the person answered', async () => {
  show();
  answer();
  expect(words('[data-mark="said"]')).toMatch(/^What you answered.*Portuguese.*Bought, or made for us/);
  expect(document.querySelector('[data-mark="looked"]')).toBeNull();
  await give(1, 'MENU.TXT', MENU);
  expect(words('[data-mark="looked"]')).toMatch(/^What we saw.*One saved screen/);
  expect(rows('screen')).toHaveLength(2);
});

/** The same small numbers for the same seed, so a red run can be run again. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
it.each(Array.from({ length: 40 }, (_, i) => i + 1))('in any order, and with time limits that run out at any moment, the page shows one shop: seed %i', async (seed) => {
  vi.useFakeTimers();
  const roll = dice(seed);
  show();
  type Part = { state: 'none' | 'reading' | 'read' | 'problem'; asked?: Asked; name: string; until: number; n: number };
  const none = (state: Part['state'] = 'none'): Part => ({ state, name: '', until: Infinity, n: 0 });
  const fresh = () => ({ folder: none(), screen: none(), own: '', maker: '', cleared: false });
  let shop = fresh();
  let [clock, dead] = [0, false];
  const old: Asked[] = [];
  const leave = (part: Part) => { if (part.asked) old.push(part.asked); };
  const given = () => shop.own !== '' || shop.maker !== '' || shop.screen.state !== 'none';
  const replace = (folder: Part) => { leave(shop.folder); leave(shop.screen); shop = { ...fresh(), folder, cleared: given() || (shop.cleared && folder.state === 'problem') }; };
  const done: string[] = [];
  /** After a file that hangs, with nothing else to read, the reader is gone for good. */
  const begun = (asked: Asked | undefined, name: string): Part => (dead ? none('problem') : { state: 'reading', asked, name, until: clock + 60_000, n: done.length });
  const steps: Record<string, () => Promise<void>> = {
    'choose folder': async () => {
      const name = `SHOP${done.length}`;
      const asked = await put(0, name);
      if (shop.folder.state === 'none') shop.folder = none('reading'); else replace(none('reading'));
      const next = begun(asked, name);
      if (next.state === 'problem') replace(next); else shop.folder = next;
    },
    'folder read': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(now(folder.asked), folderWith(whole)); shop.folder = { ...folder, state: 'read', until: Infinity }; },
    'read fails': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(now(folder.asked), { problem: 'cannotRead' }); replace(none('problem')); },
    'late answer': async () => { const late = old.pop(); if (late) await tell(late, late.kind === 'folder' ? folderWith([...whole, { point: 'serial', when: 'seen', values: { what: 'LATE' } }]) : { found: LITTLE }); },
    screen: async () => { const name = `S${done.length}.TXT`; const asked = await put(1, name); leave(shop.screen); shop.screen = begun(asked, name); },
    'screen read': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(now(part.asked), { found: LITTLE }); shop.screen = { ...part, state: 'read', until: Infinity }; },
    'screen fails': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(now(part.asked), { problem: 'noScreen' }); shop.screen = none('problem'); },
    answer: async () => { const own = roll() < 0.5 ? 'bought' : 'free'; choose('own', own); shop.own = own; await settle(); },
    owner: async () => { shop.maker = `M${done.length}`; fireEvent.change(maker(), { target: { value: shop.maker } }); await settle(); },
    'take out folder': async () => {
      const b = screen.queryByRole('button', { name: 'Take out the folder' });
      // Whatever was read, or could not be read, can be taken out.
      expect(!!b, done.join(' > ')).toBe(shop.folder.state === 'read' || shop.folder.state === 'problem');
      if (b) { fireEvent.click(b); replace(none()); await settle(); }
    },
    'start again': async () => { const b = screen.queryByRole('button', { name: 'Start again' }); if (!b) return; fireEvent.click(b); replace(none()); shop.cleared = false; await settle(); },
    'time passes': async () => {
      // To one moment before, at or after a limit, or to any other one.
      const limits = [shop.folder.until, shop.screen.until].filter(Number.isFinite);
      const near = limits.length && roll() < 0.6 ? limits[Math.floor(roll() * limits.length)]! - clock + Math.floor(roll() * 3) - 1 : Math.floor(roll() * 40_000);
      const to = clock + Math.max(0, near);
      await pass(to - clock);
      for (;;) {
        // With the same limit, the one that was asked first ends first.
        const folderFirst = shop.folder.until < shop.screen.until || (shop.folder.until === shop.screen.until && shop.folder.n < shop.screen.n);
        const [out, other] = folderFirst ? ['folder', 'screen'] as const : ['screen', 'folder'] as const;
        if (shop[out].until > to) break;
        dead ||= shop[other].state !== 'reading';
        if (out === 'folder') replace(none('problem')); else { leave(shop.screen); shop.screen = none('problem'); }
      }
      clock = to;
    },
  };
  const names = Object.keys(steps);
  for (let i = 0; i < 40; i++) {
    const name = names[Math.floor(roll() * names.length)]!;
    done.push(name);
    await steps[name]!();
    const reading = shop.folder.state === 'reading' || shop.screen.state === 'reading';
    const said = [...document.querySelectorAll('.said')].map((s) => s.textContent ?? '');
    const page = {
      reading: [...document.querySelectorAll('.note')].some((p) => p.textContent === 'Reading...'), folder: said[0]!.includes('SHOP'), folderFailed: !!document.querySelectorAll('.drop')[0]!.querySelector('.problem'), name: said[0]!.match(/SHOP\d+/)?.[0] ?? '',
      screenFailed: rows('screen').some((r) => r.includes('could not be read')), little: little(), serial: rows('serial').length, program: rows('system').length, cleared: aloud().includes(CLEARED),
      own: document.querySelector<HTMLInputElement>('.questions [data-point="own"] :checked')?.value ?? '', maker: maker().value, again: !!screen.queryByRole('button', { name: 'Start again' }),
    };
    const read = shop.folder.state === 'read';
    expect(page, done.join(' > ')).toEqual({
      reading, folder: read, folderFailed: shop.folder.state === 'problem', name: read ? shop.folder.name : '', screenFailed: shop.screen.state === 'problem', little: shop.screen.state === 'read' ? 1 : 0, serial: 0, program: read ? 1 : 0, cleared: shop.cleared,
      own: shop.own, maker: shop.maker, again: shop.folder.state !== 'none' || shop.screen.state !== 'none' || shop.own !== '' || shop.maker !== '',
    });
  }
});
