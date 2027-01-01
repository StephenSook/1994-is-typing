// The page with a reader that the test answers for, so a test decides what was found and when the answer comes.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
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
/** When another question was stopped, a new worker got this one again. */
const now = (asked?: Asked) => fake.asked.findLast((q) => q.kind === asked!.kind && q.name === asked!.name);
const give = async (which: 0 | 1, name: string, found: Finding[]) => { await tell(await put(which, name), which ? { found } : folderWith(found)); };
const ERROR: Finding[] = [{ point: 'screen', when: 'seen', values: { cols: 80, rows: 25 } }, { point: 'error200', when: 'said' }];
const MENU: Finding[] = [{ point: 'screen', when: 'seen', values: { cols: 80, rows: 25 } }];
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
/** Without the two signs that stand around a word from outside. */
const words = (at: string) => document.querySelector(at)!.textContent!.replace(/[\u2068\u2069]/g, '');
const step = () => words('.step');
const show = () => render(<Page words={say('en', en)} />);
const NOTHING = 'We found nothing that stops it';
const UNKNOWN = 'We cannot say yet';
const missing = () => words('.next');
const ALL = /^Still missing: .*Screens, Hardware key, Computers, Licence, The job, Years, and Language/;

it('what was said before the first folder stays, also when that folder fails', async () => {
  show();
  answer();
  owner();
  await give(1, 'ERROR.TXT', ERROR);
  await tell(await put(0, 'SHOP1'), { problem: 'cannotRead' });
  expect(document.querySelector('.said')!.textContent).toContain('could not be read');
  await give(0, 'SHOP2', whole);
  expect(verdict()).toBe(NOTHING);
  expect(rows('error200')).toHaveLength(1);
  expect(maker().value).toBe('Sample Software');
});
it('a screen that cannot be read is said on the sheet and holds back the yes', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  owner();
  expect(verdict()).toBe(NOTHING);
  await give(1, 'ERROR.TXT', ERROR);
  expect(rows('error200')).toHaveLength(1);
  await tell(await put(1, 'WORSE.TXT'), { problem: 'notText' });
  expect(verdict()).toBe('We cannot say yet');
  expect(rows('screen').join()).toContain('could not be read');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(verdict()).toBe(NOTHING);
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
  await give(1, 'ERROR.TXT', ERROR);
  answer();
  owner();
  await give(0, 'SHOP2', whole);
  expect(verdict()).toBe(UNKNOWN);
  expect(missing()).toMatch(ALL);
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
  expect(verdict()).toBe(UNKNOWN);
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
  expect(rows('key')).toHaveLength(1);
  expect(rows('key').join()).toMatch(/HASPDOS\.SYS.*DONGLE/);
  choose('key', 'yes');
  choose('key', 'no');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the folder' }));
  expect(rows('key').join()).not.toContain('HASPDOS.SYS');
  expect(rows('key').join()).toContain('DONGLE');
  await userEvent.click(screen.getByRole('button', { name: 'Take out the screen' }));
  expect(rows('key').join()).not.toContain('DONGLE');
  expect(fault.mock.calls.flat().join()).not.toMatch(/same key/);
});
it('gives no answer while a file is being read', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  const later = await put(1, 'MENU.TXT');
  expect(verdict()).toBe('Reading...');
  await tell(later, { found: MENU });
  expect(verdict()).toBe(NOTHING);
});
it('the part for the owner tells only which answers are missing', async () => {
  show();
  expect(step()).toMatch(/^Still missing: Your program's folder, Maker/);
  owner();
  await give(0, 'SHOP1', whole);
  expect(step()).toBe('Still missing: Licence, Language, and Computers');
  answer();
  expect(step()).toBe('No answer is missing here. The upload is not open yet, so nothing was sent.');
  choose('own', 'rent');
  expect(step()).toBe('This stops here. This program will not be uploaded.');
});
it('asks which program they start when there are more, and the answers stay with another choice', async () => {
  show();
  const windows: Finding[] = [{ point: 'system', when: 'windows', values: { what: 'B.EXE' } }];
  await tell(await put(0, 'SHOP1'), { examined: { n: 1, programs: [{ path: 'A.EXE', kind: 'dos', found: whole }, { path: 'X/B.EXE', kind: 'windows', found: windows }], rest: [{ point: 'system', when: 'pick', values: { n: 2 } }] } });
  answer();
  const which = screen.getByLabelText<HTMLSelectElement>('Which program do you start?');
  expect(which.value).toBe('');
  expect([...which.options].map((o) => o.textContent)).toEqual(['Choose', 'A.EXE', '\u2068X/B.EXE\u2069 (Windows)']);
  expect(verdict()).toBe(UNKNOWN);
  expect(missing()).toBe('Still missing: Program');
  fireEvent.change(which, { target: { value: 'X/B.EXE' } });
  expect(verdict()).toBe('This stops it');
  fireEvent.change(which, { target: { value: 'A.EXE' } });
  expect(verdict()).toBe(NOTHING);
  expect(missing()).toBe('The next step is a try with a copy.');
});
it('what we did not check stands below every answer', async () => {
  show();
  const never = () => [...document.querySelectorAll('.never li')].map((l) => l.textContent);
  const list = ['If all files are there.', 'If the tables belong to this program.', 'If the program starts.', 'If its indexes fit its tables.'];
  expect(never()).toEqual(list);
  await give(0, 'SHOP1', whole);
  answer();
  expect(verdict()).toBe(NOTHING);
  expect(never()).toEqual(list);
  choose('key', 'yes');
  expect(verdict()).toBe('This stops it');
  expect(never()).toEqual(list);
});
it('every link says what is behind it', async () => {
  show();
  await give(0, 'SHOP1', whole);
  answer();
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.grid a')];
  expect(links.length).toBeGreaterThan(5);
  for (const link of links) expect(link.textContent, link.href).toBe(link.href.includes('/docs/spikes/') ? 'how we tested this' : 'our notes on this');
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
  ['a folder with only hidden files', ['.DS_Store', 'THUMBS.DB'], { examined: NONE }, /No DOS program in this folder\./],
  ['a folder with files but no program', ['A.DBF', 'B.DBF'], { examined: NONE }, /No DOS program in this folder\./],
  ['files that cannot be opened', ['A.EXE', 'A.DBF'], { problem: 'cannotRead' }, /These files could not be read\./],
  ['a worker that ends before it read all files', ['A.EXE', 'A.DBF'], 'dies', /Our reader did not start\./],
  ['a worker that read fewer files than there are', ['A.EXE', 'A.DBF'], folderWith(whole), /These files could not be read\./],
  ['an answer that names no program', ['A.EXE'], { examined: { n: 1, programs: [{ path: 'A.EXE', kind: 'dos', found: [] }], rest: [] } }, /Still missing: Program/],
])('nothing read is never "nothing found": %s', async (_, names, reply, why) => {
  show();
  answer();
  const asked = await dropFolder(...names);
  expect(!!asked).toBe(names.length > 0);
  if (reply === 'dies') { asked!.die(); await settle(); } else if (reply) await tell(asked, reply);
  expect(verdict()).toBe(UNKNOWN);
  expect(words('.sheet')).toMatch(why);
  // The same answers with a folder that was read. So it is the folder that held it back.
  if (reply === 'dies') return;
  await tell(await dropFolder('A.EXE'), folderWith(whole));
  answer();
  expect(verdict()).toBe(NOTHING);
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
it('the sheet names the answer that was given, and says that it is an answer', async () => {
  show();
  answer();
  expect(rows('letters').join()).toMatch(/your answer.*Portuguese/);
  expect(rows('own').join()).toMatch(/your answer.*Bought, or made for us/);
  await give(1, 'MENU.TXT', MENU);
  expect(rows('screen')).toHaveLength(1);
  expect(rows('screen').join()).toMatch(/Letters.*letters, 80 by 25/);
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
  let had = false;
  const replace = (folder = none()) => { leave(shop.folder); leave(shop.screen); shop = { ...fresh(), folder }; };
  const done: string[] = [];
  const steps: Record<string, () => Promise<void>> = {
    'choose folder': async () => { const name = `SHOP${done.length}`; const asked = await put(0, name); const folder: Part = { state: 'reading', asked, name }; if (had) replace(folder); else { leave(shop.folder); shop.folder = folder; } had = true; },
    'folder read': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(now(folder.asked), folderWith(whole)); shop.folder = { ...folder, state: 'read' }; },
    'read fails': async () => { const { folder } = shop; if (folder.state !== 'reading') return; await tell(now(folder.asked), { problem: 'cannotRead' }); shop.folder = { state: 'problem', name: '' }; had = false; },
    'late answer': async () => { const late = old.pop(); if (late) await tell(late, late.kind === 'folder' ? folderWith([...whole, { point: 'serial', when: 'seen', values: { what: 'LATE' } }]) : { found: ERROR }); },
    screen: async () => { const name = `S${done.length}.TXT`; const asked = await put(1, name); leave(shop.screen); shop.screen = { state: 'reading', asked, name }; },
    'screen read': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(now(part.asked), { found: ERROR }); shop.screen = { ...part, state: 'read' }; },
    'screen fails': async () => { const part = shop.screen; if (part.state !== 'reading') return; await tell(now(part.asked), { problem: 'noScreen' }); shop.screen = { ...part, state: 'problem' }; },
    answer: async () => { const own = roll() < 0.5 ? 'bought' : 'free'; choose('own', own); shop.own = own; await settle(); },
    owner: async () => { shop.maker = `M${done.length}`; fireEvent.change(maker(), { target: { value: shop.maker } }); await settle(); },
    'start again': async () => { const b = screen.queryByRole('button', { name: 'Start again' }); if (!b) return; fireEvent.click(b); replace(); had = false; await settle(); },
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
