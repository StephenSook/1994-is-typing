// A day stays the same day, in whatever language it is shown.
import { screen as page, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { openPage } from './open-page';

const user = userEvent.setup();
const field = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)!;
const more = () => user.click(document.querySelector<HTMLElement>('.ph-more')!);
const speak = async (lang: string) => { await user.selectOptions(document.querySelector<HTMLSelectElement>('.tool-language select')!, lang); await waitFor(() => expect(document.documentElement.lang).toBe(lang)); };

async function open() {
  vi.spyOn(navigator, 'language', 'get').mockReturnValue('en-US');
  const all = await openPage();
  await more();
  for (const [name, text] of [['name', 'Ann'], ['postcode', '13010-000'], ['state', 'SP']] as const) await user.type(field(name), text);
  return all;
}
const sent = (line: { send: { mock: { calls: unknown[][] } } }) => (line.send.mock.calls.at(-1)?.[0] as { send: Record<string, string> } | undefined)?.send.birthday;
const save = () => user.click(document.querySelector<HTMLElement>('.ph-main')!);

it('a birthday that is understood is written in the new order, and the day that goes out is the same', async () => {
  const { line } = await open();
  await user.type(field('birthday'), '03041990');
  expect(field('birthday')).toHold('03/04/1990');
  await speak('fr');
  expect(field('birthday')).toHold('04/03/1990');
  await save();
  expect(sent(line)).toBe('04/03/90');
});

it('and back again, and after a change of another box', async () => {
  const { line } = await open();
  await user.type(field('birthday'), '03041990');
  await speak('fr');
  await user.type(field('city'), 'Recife');
  await speak('en');
  expect(field('birthday')).toHold('03/04/1990');
  await save();
  expect(sent(line)).toBe('04/03/90');
});

it('a birthday that is not complete keeps its words and the order in which it was begun', async () => {
  const { line } = await open();
  await user.type(field('birthday'), '0304');
  await speak('fr');
  expect(field('birthday')).toHold('03/04/');
  await user.type(field('birthday'), '1990');
  await save();
  expect(sent(line)).toBe('04/03/90');
});

it('an entry that is taken up again in another language has the same day', async () => {
  const { line, store, session } = await open();
  await user.type(field('birthday'), '03041990');
  await save();
  const [entry] = session.mine();
  session.mark(entry!.id, { refused: true });
  await user.click(page.getByRole('button', { name: 'Add another' }));
  store.set({ mine: session.mine() });
  await more();
  await speak('fr');
  await user.click(document.querySelector<HTMLElement>('.last button')!);
  await user.click(document.querySelector<HTMLElement>('.answer .ph-main')!);
  await more();
  expect(field('birthday')).toHold('04/03/1990');
  await save();
  expect(sent(line)).toBe('04/03/90');
});
