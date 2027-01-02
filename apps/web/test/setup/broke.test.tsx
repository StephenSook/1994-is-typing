// The page of /setup breaks while it is drawn. What the person told about the shop comes back, and nothing out of their files is ever kept.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { say } from '../../src/setup/words';
import { en } from '../../src/setup/words/en';
import { wordsFor, loadPack } from '../../src/words';
import { fake, FakeWorker, folderWith, start } from './fake-reader';

const breaks = vi.hoisted(() => ({ now: false }));
vi.mock('../../src/extras/fit/Sheet', async (whole) => {
  const real = await whole<typeof import('../../src/extras/fit/Sheet')>();
  return { ...real, Sheet: (p: Parameters<typeof real.Sheet>[0]) => { if (breaks.now) throw Error('broken on purpose'); return real.Sheet(p); } };
});
const { Guarded } = await import('../../src/setup/Guarded');

const reload = vi.fn();
const inStore = () => JSON.stringify({ ...sessionStorage });
beforeEach(() => {
  start(); breaks.now = false; sessionStorage.clear(); reload.mockClear();
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('location', { ...location, href: location.href, reload, toString: () => 'http://localhost/setup' });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const site = wordsFor(await loadPack('en'));
const show = () => render(<Guarded words={say('en', en)} site={site} />);
const maker = () => screen.getByLabelText<HTMLInputElement>('Maker of the program');
const country = () => screen.getByLabelText<HTMLSelectElement>('Country of the shop');
const pcs = () => document.querySelector<HTMLInputElement>('.questions [data-point="pcs"] input[value="one"]')!;
const tell = () => { fireEvent.change(maker(), { target: { value: 'Sample Software' } }); fireEvent.change(country(), { target: { value: 'BR' } }); fireEvent.click(pcs()); };
const settle = () => act(async () => { await new Promise((done) => setTimeout(done)); });
async function folder(name: string) {
  const input = document.querySelectorAll<HTMLInputElement>('input[type=file]')[0]!;
  Object.defineProperty(input, 'files', { value: [new File(['x'], name)], configurable: true });
  fireEvent.change(input);
  const asked = await vi.waitFor(() => { const q = fake.asked.findLast(({ name: n }) => n === name); if (!q) throw Error('not asked yet'); return q; });
  asked.answer(folderWith([]));
  await settle();
}
/** One more thing changes, and the page breaks on it. */
const broke = () => { breaks.now = true; fireEvent.change(screen.getByLabelText('Drive letter it lived on'), { target: { value: 'C' } }); };
const again = () => { fireEvent.click(screen.getByRole('button', { name: 'Load it again' })); expect(reload).toHaveBeenCalledOnce(); cleanup(); breaks.now = false; show(); };

it('says it, and after loading again the answers stand there', () => {
  show(); tell(); broke();
  expect(screen.getByRole('alert').textContent).toContain('That did not work. Please try again.');
  expect(screen.queryByRole('textbox')).toBeNull();
  again();
  expect([maker().value, country().value, pcs().checked]).toEqual(['Sample Software', 'BR', true]);
  expect(inStore()).toBe('{}');
});
it('nothing out of the files is kept, not even a name, and the answers do not go to another folder', async () => {
  show();
  await folder('SECRET.EXE');
  tell(); broke();
  expect(inStore()).toContain('Sample Software');
  expect(inStore()).not.toContain('SECRET');
  again();
  expect(maker().value).toBe('Sample Software');
  await folder('OTHER.EXE');
  expect(maker().value).toBe('');
  expect(document.querySelector('.cleared')).toBeTruthy();
});
it('an untouched page keeps nothing', () => {
  show();
  breaks.now = true;
  fireEvent.change(maker(), { target: { value: 'S' } });
  expect(inStore()).toBe('{}');
});
it.each(['', 'x', '{}', '{"it":{}}', '{"it":{"answers":{"pcs":"many thousands"},"owner":{"maker":"Ann","country":"","zone":"","drive":""}}}', '{"it":{"answers":{},"owner":{"maker":7,"country":"","zone":"","drive":""}}}'])('something else under that name is no answer: %s', (text) => {
  sessionStorage.setItem('1994:setup', text);
  show();
  expect(maker().value).toBe('');
});
it('"Forget everything" in another tab: nothing is written back', () => {
  show(); tell();
  window.dispatchEvent(new StorageEvent('storage', { key: null }));
  fireEvent.change(maker(), { target: { value: 'Another Name' } });
  broke();
  expect(inStore()).toBe('{}');
});
