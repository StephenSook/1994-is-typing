// The samples are our real programs, whole, and they go the way of a person's own folder. Nothing is fetched before the press.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { gunzipSync } from 'node:zlib';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { manifest, packSample, readSample } from '../../src/setup/build';
import { Page } from '../../src/setup/Page';
import { fetchSample, LARGE, SAMPLES } from '../../src/setup/samples';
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
    expect(document.querySelector('.said')!.textContent).toBe(en.noSample);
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
