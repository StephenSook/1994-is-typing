// The page with a reader that the test answers for, so a test decides what was found and when the answer comes.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Finding } from '../../src/extras/fit/verdict';
import { Page } from '../../src/setup/Page';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';
import { fake, FakeWorker, folderWith, start, whole, type Asked } from './fake-reader';

beforeEach(() => { start(); vi.stubGlobal('Worker', FakeWorker); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const settle = () => act(async () => { await new Promise((done) => setTimeout(done)); });
/** Puts one file into a picker. Gives back the question to the reader, still open. */
const put = async (which: 0 | 1, name: string, size = 1): Promise<Asked | undefined> => {
  const input = document.querySelectorAll<HTMLInputElement>('input[type=file]')[which]!;
  const file = Object.defineProperty(new File(['x'], name), 'size', { value: size });
  Object.defineProperty(input, 'files', { value: [file], configurable: true });
  const before = fake.asked.length;
  fireEvent.change(input);
  await settle();
  return fake.asked[before];
};
const tell = async (asked: Asked | undefined, a: object) => { asked!.answer(a); await settle(); };
const give = async (which: 0 | 1, name: string, found: Finding[]) => { await tell(await put(which, name), which ? { found } : folderWith(found)); };
const ERROR: Finding[] = [{ point: 'screen', when: 'letters' }, { point: 'error200', when: 'said' }];
const MENU: Finding[] = [{ point: 'screen', when: 'letters' }];
const verdict = () => document.querySelector('.verdict')!.textContent;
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
const step = () => document.querySelector('.step')!.textContent;
const show = () => render(<Page words={say('en', en)} />);
const TRY = en.works;

it('a folder that fails takes everything with it, also a screen that is still being read', async () => {
  show();
  const folder = await put(0, 'SHOP1');
  answer();
  owner();
  const late = await put(1, 'ERROR.TXT');
  await tell(folder, { problem: 'cannotRead' });
  expect(verdict()).toBe('Questions left: 7');
  expect(maker().value).toBe('');
  expect(document.querySelector('.said')!.textContent).toContain('could not be read');
  await give(0, 'SHOP2', whole);
  await tell(late, { found: ERROR });
  expect(rows('error200')).toEqual([]);
  expect(verdict()).toBe('Questions left: 7');
  expect(step()).not.toContain('Everything is here.');
});
it('a screen that cannot be read is said on the sheet and holds back the yes', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  owner();
  expect(verdict()).toBe(TRY);
  await give(1, 'ERROR.TXT', ERROR);
  expect(rows('error200')).toHaveLength(1);
  await tell(await put(1, 'WORSE.TXT'), { problem: 'notText' });
  expect(verdict()).toBe('We cannot say yet');
  expect(rows('screen').join()).toContain('could not be read');
  expect(step()).toBe('We cannot say yet');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(verdict()).toBe(TRY);
});
it('fetches its reader when it opens, and nothing because of a choice', async () => {
  show();
  await settle();
  expect(fake.made).toBe(1);
  await put(0, 'SHOP1');
  await put(0, 'BIG', 20_000_001);
  await give(0, 'SHOP2', whole);
  await put(1, 'MENU.TXT');
  expect(fake.made).toBe(1);
});
it('another folder takes everything of the first shop with it', async () => {
  show();
  await give(0, 'SHOP1', whole);
  await give(1, 'ERROR.TXT', ERROR);
  answer();
  owner();
  await give(0, 'SHOP2', whole);
  expect(verdict()).toBe('Questions left: 7');
  expect(rows('error200')).toEqual([]);
  expect(maker().value).toBe('');
  expect(screen.getByLabelText<HTMLSelectElement>('Country of the shop').value).toBe('');
});
it('one button empties the page, and is not there when the page is empty', async () => {
  show();
  expect(screen.queryByRole('button', { name: 'Start again' })).toBeNull();
  await give(0, 'SHOP1', whole);
  answer();
  owner();
  await userEvent.click(screen.getByRole('button', { name: 'Start again' }));
  expect(verdict()).toBe('Questions left: 7');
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
  expect(rows('key')).toHaveLength(2);
  choose('key', 'yes');
  choose('key', 'no');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  expect(rows('key').join()).not.toContain('HASPDOS.SYS');
  expect(rows('key').join()).toContain('DONGLE');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(rows('key').join()).not.toContain('DONGLE');
  expect(fault.mock.calls.flat().join()).not.toMatch(/same key/);
});
it('gives no answer and is not ready while a file is being read', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  owner();
  expect(step()).toContain('Everything is here.');
  const later = await put(1, 'MENU.TXT');
  expect(verdict()).toBe('Reading...');
  expect(step()).toBe('Reading...');
  await tell(later, { found: MENU });
  expect(verdict()).toBe(TRY);
  expect(step()).toContain('Everything is here.');
});
it('asks which program they start when there are more, and another choice starts over', async () => {
  show();
  const windows: Finding[] = [{ point: 'files', when: 'dbase', values: { n: 2 } }, { point: 'system', when: 'windows', values: { what: 'B.EXE' } }];
  await tell(await put(0, 'SHOP1'), { examined: { programs: [{ path: 'A.EXE', kind: 'dos', found: whole }, { path: 'X/B.EXE', kind: 'windows', found: windows }], rest: [] } });
  answer();
  const which = screen.getByLabelText<HTMLSelectElement>('Which program do you start?');
  expect(which.value).toBe('');
  expect([...which.options].map((o) => o.textContent)).toEqual(['Choose', 'A.EXE', '\u2068X/B.EXE\u2069 (Windows)']);
  expect(verdict()).toBe('We cannot say yet');
  expect(document.querySelector('.missing')!.textContent).toContain('Program');
  fireEvent.change(which, { target: { value: 'A.EXE' } });
  expect(verdict()).toBe(TRY);
  fireEvent.change(which, { target: { value: 'X/B.EXE' } });
  expect(verdict()).toBe('Leave it alone, or replace it');
  choose('key', 'no');
  expect(document.querySelectorAll('.questions :checked:not(option)')).toHaveLength(1);
});
it('a folder without a program never makes the page ready', async () => {
  show();
  await tell(await put(0, 'SHOP1'), { examined: { programs: [], rest: [{ point: 'files', when: 'other' }, { point: 'system', when: 'none' }] } });
  answer();
  owner();
  expect(verdict()).toBe('We cannot say yet');
  expect(document.querySelector('.missing')!.textContent).toMatch(/Program/);
  expect(step()).toBe('We cannot say yet');
});
it('says so when the worker does not start', async () => {
  vi.stubGlobal('Worker', function Worker() { throw new Error('not allowed'); });
  show();
  await put(0, 'SHOP1');
  expect(await screen.findByText(/^Our reader did not start\. Load this page again/)).toBeTruthy();
});
it('offers UTC, also after another zone was chosen', () => {
  show();
  const zone = screen.getByLabelText<HTMLSelectElement>('Time zone of the shop');
  fireEvent.change(zone, { target: { value: 'America/Sao_Paulo' } });
  fireEvent.change(zone, { target: { value: 'UTC' } });
  expect(zone.value).toBe('UTC');
});
it('the sheet names the language and the licence that were chosen', () => {
  show();
  answer();
  const facts = within(document.querySelector('.sheet dl')!);
  expect(facts.getByText('Portuguese')).toBeTruthy();
  expect(facts.getByText('Bought, or made for us')).toBeTruthy();
  choose('own', 'rent');
  expect(facts.getByText('We rent it')).toBeTruthy();
});

/** The same small numbers for the same seed, so a red run can be run again. */
const dice = (seed: number) => () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
it.each(Array.from({ length: 25 }, (_, i) => i + 1))('in any order the page shows one shop, and only what belongs to it: seed %i', async (seed) => {
  const roll = dice(seed);
  show();
  type Part = { state: 'none' | 'reading' | 'read' | 'problem'; asked?: Asked; name: string };
  const none = (): Part => ({ state: 'none', name: '' });
  const fresh = () => ({ folder: none(), screen: none(), own: '', maker: '' });
  let shop = fresh();
  const old: Asked[] = [];
  const leave = (part: Part) => { if (part.asked) old.push(part.asked); };
  const replace = (folder = none()) => { leave(shop.folder); leave(shop.screen); shop = { ...fresh(), folder }; };
  const done: string[] = [];
  const steps: Record<string, () => Promise<void>> = {
    'choose folder': async () => { const name = `SHOP${done.length}`; const asked = await put(0, name); replace({ state: 'reading', asked, name }); },
    'folder read': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(folder.asked, folderWith(whole)); shop.folder = { ...folder, state: 'read' }; },
    'read fails': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(folder.asked, { problem: 'cannotRead' }); replace({ state: 'problem', name: '' }); },
    'late answer': async () => { const late = old.pop(); if (late) await tell(late, late.kind === 'folder' ? folderWith([...whole, { point: 'serial', when: 'seen', values: { what: 'LATE' } }]) : { found: ERROR }); },
    screen: async () => { const name = `S${done.length}.TXT`; const asked = await put(1, name); leave(shop.screen); shop.screen = { state: 'reading', asked, name }; },
    'screen read': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(part.asked, { found: ERROR }); shop.screen = { ...part, state: 'read' }; },
    'screen fails': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(part.asked, { problem: 'noScreen' }); shop.screen = { ...part, state: 'problem' }; },
    answer: async () => { const own = roll() < 0.5 ? 'bought' : 'free'; choose('own', own); shop.own = own; await settle(); },
    owner: async () => { shop.maker = `M${done.length}`; fireEvent.change(maker(), { target: { value: shop.maker } }); await settle(); },
    'start again': async () => { const b = screen.queryByRole('button', { name: 'Start again' }); if (!b) return; fireEvent.click(b); replace(); await settle(); },
  };
  const names = Object.keys(steps);
  for (let i = 0; i < 40; i++) {
    const name = names[Math.floor(roll() * names.length)]!;
    done.push(name);
    await steps[name]!();
    const reading = shop.folder.state === 'reading' || shop.screen.state === 'reading';
    const said = [...document.querySelectorAll('.said')].map((s) => s.textContent ?? '');
    const page = {
      reading: verdict() === 'Reading...', folder: said[0]!.includes('SHOP'), folderFailed: !!document.querySelectorAll('.drop')[0]!.querySelector('.problem'), name: said[0]!.match(/SHOP\d+/)?.[0] ?? '',
      screenFailed: rows('screen').some((r) => r.includes('could not be read')), error200: rows('error200').length, serial: rows('serial').length, program: rows('system').length,
      own: document.querySelector<HTMLInputElement>('.questions [data-point="own"] :checked')?.value ?? '', maker: maker().value, again: !!screen.queryByRole('button', { name: 'Start again' }),
    };
    const read = shop.folder.state === 'read';
    expect(page, done.join(' > ')).toEqual({
      reading, folder: read, folderFailed: shop.folder.state === 'problem', name: read ? shop.folder.name : '', screenFailed: shop.screen.state === 'problem', error200: shop.screen.state === 'read' ? 1 : 0, serial: 0, program: read ? 1 : 0,
      own: shop.own, maker: shop.maker, again: shop.folder.state !== 'none' || shop.screen.state !== 'none' || shop.own !== '' || shop.maker !== '',
    });
  }
});
