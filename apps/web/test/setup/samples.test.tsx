// The samples are our real programs, whole, and they go the way of a person's own folder. Nothing is fetched before the press.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { gunzipSync } from 'node:zlib';
import { cpSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { manifest, packSample, readSample } from '../../src/setup/build';
import { Page } from '../../src/setup/Page';
import { fetchSample, LARGE, SAMPLES } from '../../src/setup/samples';
import { WALK } from '../../src/setup/shop';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';
import { fake, FakeWorker, folderWith, start, whole } from './fake-reader';
import { programs, real } from './kit';

const fetched: string[] = [];
let answer: () => Promise<unknown>;
beforeEach(() => {
  start(); fetched.length = 0; vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('fetch', (url: string) => { fetched.push(url); return answer(); });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 5)); });
const pack = (id: string) => { const b = gunzipSync(packSample(id)); return { ok: true, arrayBuffer: () => Promise.resolve(Uint8Array.from(b).buffer) }; };
const button = (name: string) => screen.getByRole('button', { name: new RegExp(name.replaceAll('.', '\\.')) });

it.each(SAMPLES.map((s) => [s.id, s] as const))('%s: every file as it stands in our repo, under a licence that lets us serve it', async (id, sample) => {
  expect(JSON.parse(readFileSync(resolve(programs, id, 'manifest.json'), 'utf8'))).toMatchObject({ mayShare: true, mayHost: true, name: sample.name, maker: sample.maker });
  answer = () => Promise.resolve(pack(id));
  const files = await fetchSample(sample)(() => false);
  if (typeof files === 'string') throw new Error(files);
  const name = (path: string) => path.split('/').at(-1)!;
  const ours = new Map(real(id).map(([path, b]) => [name(path), b]));
  expect(files.map(({ path }) => name(path)).sort()).toEqual([...ours.keys()].sort());
  for (const { path, file } of files) {
    expect(path.split('/')[0]).toBe(sample.name);
    const b = await new Promise<ArrayBuffer>((done) => { const r = new FileReader(); r.onload = () => { done(r.result as ArrayBuffer); }; r.readAsArrayBuffer(file!); });
    expect(Buffer.from(b).equals(Buffer.from(ours.get(name(path))!)), path).toBe(true);
  }
  expect(packSample(id)).toHaveLength(sample.bytes);
});
it('a program that we may not serve stops the build', () => {
  expect(readSample('fluxo', manifest('fluxo')).name).toBe('Fluxo de Caixa');
  for (const not of [{ mayShare: false }, { mayHost: false }]) expect(() => readSample('fluxo', { ...manifest('fluxo'), ...not })).toThrow('does not let us serve it');
});

it('a press fetches one sample, the reader gets its files, and the sheet says whose it is', async () => {
  render(<Page words={say('en', en)} />);
  await settle();
  expect(fetched).toEqual([]);
  // The size stands beside the large one only.
  for (const s of SAMPLES) expect(button(s.name).textContent?.includes('B)'), s.id).toBe(s.bytes > LARGE);
  const fluxo = SAMPLES.find((s) => s.id === 'fluxo')!;
  answer = () => Promise.resolve(pack('fluxo'));
  fireEvent.click(button(fluxo.name));
  await settle();
  expect(fetched).toEqual([fluxo.url]);
  expect(fake.asked).toHaveLength(1);
  expect(fake.asked[0]!.name).toMatch(/^Fluxo de Caixa\//);
  const found = folderWith(whole);
  fake.asked[0]!.answer({ examined: { ...found.examined, n: real('fluxo').length } });
  await settle();
  const sheet = document.querySelector('.sheet')!;
  expect(sheet.querySelector('.sample')!.textContent).toContain('Our sample, not your program');
  expect(sheet.querySelector('.sample')!.textContent).toContain(fluxo.maker);
  expect(sheet.querySelector('dl')).toBeNull();
  expect([...sheet.querySelectorAll('.sample a')].map((a) => a.getAttribute('href'))).toEqual([expect.stringContaining('programs/fluxo/LICENSE'), fluxo.source]);
  expect(sheet.querySelector('.sample')!.textContent).toContain('Apache-2.0');
  // Nobody answered anything for the visitor.
  expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  // A folder of their own takes its place, and then nothing is ours any more.
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'A.EXE')], configurable: true });
  fireEvent.change(input);
  await settle();
  fake.asked.at(-1)!.answer(folderWith(whole));
  await settle();
  expect(document.querySelector('.sample')).toBeNull();
  expect(document.querySelector('.sheet dl')!.textContent).toContain('A.EXE');
});
it('the sheet still says whose it is after another program of the sample is chosen', async () => {
  render(<Page words={say('en', en)} />);
  answer = () => Promise.resolve(pack('dhpos'));
  fireEvent.click(button('DH Cash Register'));
  await settle();
  const program = (path: string) => ({ path, kind: 'dos', found: whole });
  fake.asked[0]!.answer({ examined: { n: real('dhpos').length, programs: [program('A.EXE'), program('B.EXE')], rest: whole } });
  await settle();
  const select = document.querySelector('.which select')!;
  for (const value of ['A.EXE', 'B.EXE']) { fireEvent.change(select, { target: { value } }); expect(document.querySelector('.sample')).not.toBeNull(); }
});
it('a sample that does not arrive, or not whole, says so, and not that the files are bad', async () => {
  render(<Page words={say('en', en)} />);
  for (const bad of [() => Promise.reject(new TypeError('offline')), () => Promise.resolve({ ok: false }), () => Promise.resolve({ ok: false, arrayBuffer: () => Promise.resolve(Uint8Array.from(gunzipSync(packSample('fluxo'))).buffer) }), () => Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(Uint8Array.from(gunzipSync(packSample('fluxo')).subarray(0, -9)).buffer) })]) {
    answer = bad;
    fireEvent.click(button('Fluxo de Caixa'));
    await settle();
    expect(document.querySelector('.said .problem')!.textContent).toBe(en.noSample);
    expect(fake.asked).toHaveLength(0);
  }
});
it('a program that nobody could open stands above all that we saw', async () => {
  render(<Page words={say('en', en)} />);
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], 'A.EXE')], configurable: true });
  fireEvent.change(input);
  await settle();
  fake.asked[0]!.answer(folderWith([whole[0]!, { point: 'system', when: 'unread', values: { what: 'A.EXE' } }]));
  await settle();
  const text = document.querySelector('.sheet')!.textContent;
  expect(text.indexOf('We could not read')).toBeGreaterThan(0);
  expect(text.indexOf('We could not read')).toBeLessThan(text.indexOf(en.notChecked));
  expect(text.split('We could not read')).toHaveLength(2);
});

const choose = async (name: string) => {
  const input = document.querySelector<HTMLInputElement>('input[type=file]')!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], name)], configurable: true });
  fireEvent.change(input);
  await settle();
};
const sample = async (id: 'fluxo' | 'dhpos' | 'sccv', found = whole) => {
  answer = () => Promise.resolve(pack(id));
  fireEvent.click(button(SAMPLES.find((s) => s.id === id)!.name));
  await settle();
  fake.asked.at(-1)!.answer({ examined: { ...folderWith(found).examined, n: real(id).length } });
  await settle();
};
const maker = () => screen.getByLabelText<HTMLInputElement>(en.maker);
const pictures = () => screen.getByRole<HTMLInputElement>('radio', { name: en.pictures });
/** What stops a program takes the form for its owner away. This brings it back. */
const letters = () => { fireEvent.click(screen.getByRole('radio', { name: en.letters })); };
const mine = () => { fireEvent.change(maker(), { target: { value: 'Ana Software' } }); fireEvent.click(pictures()); };

it('M1: nothing of the person stands on the sheet of a sample, and all of it comes back when the sample goes', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  const text = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')][1]!;
  Object.defineProperty(text, 'files', { value: [new File(['F1 Help'], 'MENU.TXT')], configurable: true });
  fireEvent.change(text);
  await settle();
  fake.asked.at(-1)!.answer({ found: [{ point: 'keys', when: 'some', values: { what: 'F1 Help' } }] });
  await settle();
  const sheet = () => document.querySelector<HTMLElement>('.sheet')!;
  expect(sheet().dataset.verdict).toBe('stops');
  await sample('fluxo');
  expect(sheet().dataset.verdict).toBe('onlyTry');
  for (const word of ['Ana Software', 'F1 Help', en.pictures]) expect(sheet().textContent, word).not.toContain(word);
  expect(maker().value).toBe('');
  expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  // Another sample, and an answer about it: neither is theirs.
  fireEvent.click(screen.getByRole('radio', { name: en.rent }));
  await sample('sccv');
  expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  fireEvent.click(screen.getByRole('button', { name: en.removeFolder }));
  expect(pictures().checked).toBe(true);
  expect(sheet().textContent).toContain('F1 Help');
  letters();
  expect(maker().value).toBe('Ana Software');
  expect(document.querySelector('.sample')).toBeNull();
  expect(document.querySelector('.cleared')).toBeNull();
});
it('M1: a folder of their own behind a sample takes their own answers, as their first folder does', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  await sample('fluxo');
  fireEvent.click(screen.getByRole('radio', { name: en.rent }));
  await choose('A.EXE');
  fake.asked.at(-1)!.answer(folderWith(whole));
  await settle();
  expect([...document.querySelectorAll<HTMLInputElement>('input:checked')]).toEqual([pictures()]);
  letters();
  expect(maker().value).toBe('Ana Software');
  expect(document.querySelector('.sample')).toBeNull();
  // And the folder that they had comes back as well.
  await sample('dhpos');
  expect(document.querySelector('.sheet')!.textContent).not.toContain('Ana Software');
  fireEvent.click(screen.getByRole('button', { name: en.removeFolder }));
  expect(document.querySelector('.sheet dl')!.textContent).toContain('A.EXE');
  expect(maker().value).toBe('Ana Software');
  // To start again empties everything, also what waits behind a sample.
  await sample('fluxo');
  fireEvent.click(screen.getByRole('button', { name: en.again }));
  expect(maker().value).toBe('');
});
it('M1: after "Start again" nothing from before a sample comes back with the next folder', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  await sample('fluxo');
  fireEvent.click(screen.getByRole('button', { name: en.again }));
  await choose('A.EXE');
  fake.asked.at(-1)!.answer(folderWith(whole));
  await settle();
  expect(document.querySelectorAll('input:checked')).toHaveLength(0);
  expect(maker().value).toBe('');
});
it('M1: what the person had comes back also after two programs of a sample were chosen', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  answer = () => Promise.resolve(pack('dhpos'));
  fireEvent.click(button('DH Cash Register'));
  await settle();
  const program = (path: string) => ({ path, kind: 'dos', found: whole });
  fake.asked.at(-1)!.answer({ examined: { n: real('dhpos').length, programs: [program('A.EXE'), program('B.EXE')], rest: whole } });
  await settle();
  for (const value of ['A.EXE', 'B.EXE']) fireEvent.change(document.querySelector('.which select')!, { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: en.removeFolder }));
  expect(pictures().checked).toBe(true);
  letters();
  expect(maker().value).toBe('Ana Software');
});
it('M1: a screen that was still being read does not come back as one that is read for ever', async () => {
  render(<Page words={say('en', en)} />);
  const text = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')][1]!;
  Object.defineProperty(text, 'files', { value: [new File(['F1 Help'], 'MENU.TXT')], configurable: true });
  fireEvent.change(text);
  await settle();
  expect(document.body.textContent).toContain(en.reading);
  await sample('fluxo');
  fireEvent.click(screen.getByRole('button', { name: en.removeFolder }));
  await settle();
  expect(document.body.textContent).not.toContain(en.reading);
});
it('M1: a sample that fails can be taken out, and what the person had comes back', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  answer = () => Promise.reject(new TypeError('offline'));
  fireEvent.click(button('Fluxo de Caixa'));
  await settle();
  expect(pictures().checked).toBe(false);
  fireEvent.click(screen.getByRole('button', { name: en.removeFolder }));
  expect(pictures().checked).toBe(true);
});
it('a sample that never arrives is given up', async () => {
  render(<Page words={say('en', en)} />);
  vi.useFakeTimers();
  try {
    answer = () => new Promise(() => { /* the line is dead */ });
    fireEvent.click(button('Fluxo de Caixa'));
    await act(() => vi.advanceTimersByTimeAsync(WALK - 1));
    expect(document.querySelector('.said .problem')).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(document.querySelector('.said .problem')).not.toBeNull();
  } finally { vi.useRealTimers(); }
});
it('M2: whose program it is is read aloud with the answer, and with the folder', async () => {
  render(<Page words={say('en', en)} />);
  await sample('fluxo');
  const [box] = document.querySelectorAll('.said');
  const answerBox = document.querySelector('.sheet [role=status]')!;
  for (const status of [box!, answerBox]) expect(status.textContent).toContain('Our sample, not your program');
  expect(answerBox.textContent).toContain(en.onlyTry);
});
it('M3: only the line that went up leaves its row', async () => {
  render(<Page words={say('en', en)} />);
  await choose('A.EXE');
  fake.asked[0]!.answer(folderWith([{ point: 'system', when: 'unread', values: { what: 'A.EXE' } }, { point: 'system', when: 'broken', values: { what: 'B.EXE' } }]));
  await settle();
  expect(document.querySelector('.closed')!.textContent).toContain('A.EXE');
  const row = document.querySelector('[data-mark=open] [data-point=system]')!;
  expect(row.textContent).toContain('B.EXE');
  expect(row.textContent).not.toContain('A.EXE');
});
it('M5: each credit that the maker or the licence asks for, also when our reader fails over the sample', async () => {
  render(<Page words={say('en', en)} />);
  for (const [id, words, links] of [['sccv', 'GPL-3.0', ['lcarlin/SCCV']], ['fluxo', 'Apache-2.0', ['joacir/fluxo-caixa-clipper']], ['dhpos', 'Dale Harris', ['http://keyhut.com', 'http://keyhut.com/pos.zip']]] as const) {
    answer = () => Promise.resolve(pack(id));
    fireEvent.click(button(SAMPLES.find((s) => s.id === id)!.name));
    await settle();
    fake.asked.at(-1)!.answer({ problem: 'cannotRead' });
    await settle();
    expect(document.querySelector('.said .problem')!.textContent).toBe(en.cannotRead);
    const credit = document.querySelector('.sheet .sample')!;
    expect(credit.textContent, id).toContain(words);
    const hrefs = [...credit.querySelectorAll('a')].map((a) => a.getAttribute('href')!);
    expect(hrefs[0]).toContain(`programs/${id}/LICENSE`);
    for (const link of links) expect(hrefs.some((h) => h.endsWith(link) || h.includes(`${link}/`)), link).toBe(true);
  }
});
it('M1: while a sample is on its way, and when it fails, the piece that is read aloud says so and gives no answer', async () => {
  render(<Page words={say('en', en)} />);
  const aloud = () => document.querySelector('.sheet [role=status]')!.textContent;
  let fail: (e: Error) => void = () => { /* set below */ };
  answer = () => new Promise((_, no) => { fail = no; });
  fireEvent.click(button('Fluxo de Caixa'));
  await settle();
  const none = () => { for (const word of [en.onlyTry, en.stops, en.next]) expect(aloud()).not.toContain(word); expect(document.querySelector('.jump')).toBeNull(); expect(document.querySelector<HTMLElement>('.sheet')!.dataset.verdict).toBeUndefined(); };
  expect(aloud()).toContain(en.reading);
  none();
  fail(new TypeError('offline'));
  await settle();
  expect(aloud()).toContain(en.noSample);
  expect(aloud()).toContain('Our sample, not your program');
  none();
  await sample('fluxo');
  expect(aloud()).toContain(en.onlyTry);
});
it('M1: while a folder is on its way, only what the person answered stops the form for its owner, and one line says that we read', async () => {
  render(<Page words={say('en', en)} />);
  mine();
  expect(document.querySelector('.step')!.textContent).toBe(en.stopped);
  await choose('A.EXE');
  expect(document.querySelector('.step')!.textContent).toBe(en.stopped);
  expect(document.querySelector('.sheet [role=status] .verdict')!.textContent).toBe(en.stops);
  const text = [...document.querySelectorAll<HTMLInputElement>('input[type=file]')][1]!;
  Object.defineProperty(text, 'files', { value: [new File(['F1 Help'], 'MENU.TXT')], configurable: true });
  fireEvent.change(text);
  await settle();
  expect(document.querySelectorAll('.note')).toHaveLength(1);
});
it('M2: the list of files can have the line ends of Windows and a star before each name, and a Mac may leave its own file there', () => {
  const copy = (spoil: (list: string) => string) => { const to = mkdtempSync(join(tmpdir(), 'samples-')); cpSync(resolve(programs, 'fluxo'), join(to, 'fluxo'), { recursive: true }); const list = join(to, 'fluxo/FILES.sha256'); writeFileSync(list, spoil(readFileSync(list, 'utf8'))); return to; };
  for (const spoil of [(l: string) => l.replaceAll('\n', '\r\n'), (l: string) => l.replaceAll('  ', ' *')]) {
    const from = copy(spoil);
    expect(readFileSync(join(from, 'fluxo/FILES.sha256'), 'utf8')).not.toBe(readFileSync(resolve(programs, 'fluxo/FILES.sha256'), 'utf8'));
    writeFileSync(join(from, 'fluxo/book/.DS_Store'), 'x');
    expect(Buffer.from(packSample('fluxo', from)).equals(Buffer.from(packSample('fluxo')))).toBe(true);
  }
});
it('M6: a file that is missing, changed or too many stops the build', () => {
  const copy = (spoil: (to: string) => void) => { const to = mkdtempSync(join(tmpdir(), 'samples-')); for (const id of ['fluxo', 'sccv']) cpSync(resolve(programs, id), join(to, id), { recursive: true }); spoil(to); return to; };
  const packed = packSample as (id: string, from?: string) => Uint8Array;
  expect(Buffer.from(packed('fluxo', copy(() => { /* whole */ }))).equals(Buffer.from(packed('fluxo')))).toBe(true);
  expect(() => packed('fluxo', copy((to) => { renameSync(join(to, 'fluxo/book'), join(to, 'away')); }))).toThrow();
  expect(() => packed('fluxo', copy((to) => { renameSync(join(to, 'fluxo/book/BANCO.DBF'), join(to, 'away')); }))).toThrow('missing BANCO.DBF');
  expect(() => packed('fluxo', copy((to) => { writeFileSync(join(to, 'fluxo/book/BANCO.DBF'), 'x'); }))).toThrow('wrong BANCO.DBF');
  expect(() => packed('fluxo', copy((to) => { writeFileSync(join(to, 'fluxo/book/MORE.DBF'), 'x'); }))).toThrow('wrong MORE.DBF');
  // The pack that the practice copy serves is held against the same list.
  expect(() => packed('sccv', copy((to) => { const list = join(to, 'sccv/FILES.sha256'); writeFileSync(list, readFileSync(list, 'utf8').replace(/^.*CVALMOX\.DBF\n/m, '')); }))).toThrow('wrong CVALMOX.DBF');
});
it('L1: the pack of another sample is not taken for this one', async () => {
  answer = () => Promise.resolve(pack('sccv'));
  expect(await fetchSample(SAMPLES.find((s) => s.id === 'fluxo')!)(() => false)).toBe('noSample');
});
it('under the folder stands the answer, with a way to the sheet that takes the keyboard along', async () => {
  render(<Page words={say('en', en)} />);
  expect(document.querySelector('.jump')).toBeNull();
  await sample('fluxo');
  const jump = document.querySelector('.jump')!;
  expect(jump.textContent).toBe(`${en.onlyTry} ${en.answer}`);
  expect(jump.closest('[role=status]')).toBeNull();
  const link = jump.querySelector('a')!;
  fireEvent.click(link);
  expect(document.activeElement).toBe(document.querySelector(link.getAttribute('href')!));
  expect(document.activeElement!.closest('.sheet')).not.toBeNull();
});
