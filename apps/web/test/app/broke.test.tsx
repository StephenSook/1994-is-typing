// An error while the page is drawn takes all of it away, the form too. The person has to read that, and what they typed has to be there after the page is loaded again.
import { act, cleanup, render, screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RecordRow } from '@1994/contract';
import { forgetBrowser } from '../../src/app/forget';
import { atRest, openNow } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { Visit } from '../../src/app/Visit';
import { openSession } from '../../src/session';
import { loadWords } from '../../src/words';
import { plain } from '../look/see';
import { openPage } from './open-page';

const breaks = vi.hoisted(() => ({ phone: false, page: false }));
vi.mock('../../src/phone/view/Spoken', async (whole) => {
  const real = await whole<typeof import('../../src/phone/view/Spoken')>();
  return { ...real, Spoken: (p: Parameters<typeof real.Spoken>[0]) => { if (breaks.phone) throw Error('the phone broke'); return real.Spoken(p); } };
});
vi.mock('../../src/app/useSample', async (whole) => {
  const real = await whole<typeof import('../../src/app/useSample')>();
  return { ...real, useSample: (p: Parameters<typeof real.useSample>[0]) => { if (breaks.page) throw Error('the page broke'); real.useSample(p); } };
});

const user = userEvent.setup();
const SHOP = '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01';
const field = (name: string) => page.getByRole('textbox', { name }) as HTMLInputElement;
const button = (name: string) => page.getByRole('button', { name: (n) => plain(n) === name });
const write = async (name: string, text: string) => { await user.clear(field(name)); await user.type(field(name), text); };
const reload = vi.fn();
const inStore = () => JSON.stringify({ ...sessionStorage });

beforeEach(() => {
  breaks.phone = breaks.page = false;
  sessionStorage.clear(); localStorage.clear(); reload.mockClear();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.stubGlobal('location', { ...location, href: location.href, reload });
});
afterEach(() => { vi.unstubAllGlobals(); vi.stubGlobal('fetch', () => new Promise(() => undefined)); });

/** Something in this part breaks with the next thing that the page hears. */
const broke = async (what: keyof typeof breaks, { store }: Awaited<ReturnType<typeof openPage>>) => { breaks[what] = true; await act(async () => void store.set({ waiting: 1 })); };
/** The person taps the one button, and the browser loads the page anew. */
async function loadAgain(more: Parameters<typeof openPage>[0] = {}) {
  await user.click(button('Load it again'));
  expect(reload).toHaveBeenCalledOnce();
  cleanup();
  breaks.phone = breaks.page = false;
  return openPage(more);
}

it.each(['phone', 'page'] as const)('an error while the %s is drawn: the person reads it, and what they typed is there after loading again', async (what) => {
  const all = await openPage();
  await write('Name', 'Ann Lee');
  await write('Address', '2 Way');
  await broke(what, all);
  expect(plain(page.getByRole('alert').textContent!)).toContain('That did not work.');
  expect(page.queryByRole('textbox')).toBeNull();
  await loadAgain();
  expect([field('Name').value, field('Address').value]).toEqual(['Ann Lee', '2 Way']);
  // From here on it stands in the form only.
  expect(inStore()).not.toContain('Ann Lee');
});

it('an open record: only the person\'s own words are kept, and the record is read again before anything goes', async () => {
  const row: RecordRow = { rev: 1, formId: customer.id, key: '923', rowVersion: 1, hash: 'a'.repeat(64), copy: 'c'.repeat(64), values: { name: 'SAMPLE, ANN', address: '1 WAY', city: 'RECIFE' } };
  const find = vi.fn(async () => [row]);
  const now = { shopId: SHOP, link: 'open' as const };
  const all = await openPage({ now, line: { find } });
  await user.click(button('More'));
  await user.click(button('Find a record'));
  await user.keyboard('ann{Enter}');
  await user.click(await page.findByRole('button', { name: /SAMPLE, ANN/ }));
  await write('Address', '2 Way');
  await broke('phone', all);
  expect(inStore()).toContain('2 Way');
  for (const told of ['SAMPLE, ANN', '1 WAY', 'RECIFE']) expect(inStore()).not.toContain(told);
  await loadAgain({ now, line: { find: () => new Promise(() => undefined) } });
  expect(field('Address').value).toBe('2 Way');
  await user.click(button('Save'));
  expect(plain(document.querySelector('.ph-foot')!.textContent!)).toContain('This takes a moment.');
});

it('an empty form leaves nothing behind', async () => {
  await broke('phone', await openPage());
  expect(page.getByRole('alert')).toBeTruthy();
  expect(inStore()).toBe('{}');
});

it('a browser that keeps nothing: the person reads that before they load again', async () => {
  const all = await openPage();
  await write('Name', 'Ann Lee');
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('closed', 'SecurityError'); });
  await broke('phone', all);
  expect(plain(page.getByRole('alert').textContent!)).toContain('This phone has no room to keep it.');
});

it('"Forget everything" takes the kept words too, here and after the same tap in another tab', async () => {
  const all = await openPage();
  await write('Name', 'Ann Lee');
  await broke('phone', all);
  expect(inStore()).toContain('Ann Lee');
  breaks.phone = false;
  await act(async () => void window.dispatchEvent(new StorageEvent('storage', { key: null })));
  expect(inStore()).not.toContain('Ann Lee');
  await waitFor(() => expect(field('Name').value).toBe(''));
  sessionStorage.setItem('1994:typed', '{"values":{"name":"Ann Lee"},"unsure":[]}');
  await forgetBrowser([]);
  expect(inStore()).toBe('{}');
});

it.each(['', 'x', '{}', '[]', 'null', '{"values":{"name":7},"unsure":[]}', '{"values":{"name":"Ann"}}'])('something else under that name is no draft: %s', async (text) => {
  sessionStorage.setItem('1994:typed', text);
  const session = openSession();
  const words = await loadWords('en');
  await act(async () => void render(<Visit begin={() => ({ session, store: openNow(atRest(false, [], 0)) })} connect={null} practise={() => Promise.reject(Error('none'))} words={words} />));
  expect(field('Name').value).toBe('');
});
