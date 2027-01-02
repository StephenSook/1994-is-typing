// What a person reads and can do with an entry of a shop that is over, for every state that it can have had.
import { act, screen as page } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import type { Mine } from '../../src/session';
import { ID, maria, mine, openPage } from './open-page';
import { phone } from './real-line';
import { ripe } from './ripe';

const user = userEvent.setup();
const [OLD, NEW] = ['5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e04', '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e02'];
const row = { key: '923', rowVersion: 1, seenHash: '1'.repeat(64) };
const foot = () => document.querySelector<HTMLElement>('.answer')!;
const buttons = () => [...foot().querySelectorAll('button')].map((b) => b.textContent);

async function open(more: Partial<Mine>, values: Record<string, string> = maria) {
  const all = await openPage({ now: { shopId: NEW, link: 'open' }, entries: [mine(values, { shopId: OLD, tried: true, taken: true, ...more })] });
  await user.click(page.getAllByRole('button').find((b) => b.closest('.last'))!);
  return all;
}

it.each(['missing', 'there'] as const)('a person looks for an entry of a shop that is over and says "%s": only one that is there may leave by itself', async (noted) => {
  const { open: start, opened, all, database, over } = phone();
  database.read_job = async () => ({ id: ID, kind: 'add', state: 'unsure', stateVersion: 3, reason: 'strange_screen' });
  const first = start();
  await first.is('busy');
  await first.save(mine(undefined, { shopId: opened[0] }));
  await vi.waitFor(() => expect(first.session.mine()[0]?.heard?.state).toBe('unsure'));
  first.session.mark(ID, { noted });
  first.line.close();
  all.set('1994:shop', JSON.stringify({ ...JSON.parse(all.get('1994:shop')!), endsAt: '2020-01-01T00:00:00Z' }));
  over.add(opened[0]!);
  for (const visit of [1, 2]) {
    const next = start();
    await next.is('busy');
    expect(next.session.mine().map((e) => e.id), `visit ${visit}`).toEqual(noted === 'missing' ? [ID] : []);
    next.line.close();
  }
});

const STATES = [['waiting', { state: 'waiting' }], ['typing', { state: 'typing' }], ['checking', { state: 'checking' }], ['unsure', { state: 'unsure' }], ['two words', { torn: true }], ['set aside', { state: 'set_aside' }], ['refused', { state: 'refused' }], ['conflict', { state: 'conflict' }], ['saved, no proof', { state: 'saved' }], ['undone, no proof', { state: 'undone' }], ['nothing heard', undefined]] as const;
it.each(STATES.flatMap(([name, heard]) => ([undefined, 'missing'] as const).map((noted) => [name, noted, heard] as const)))('%s, noted %s: three ways on, and no question about a screen that is not there any more', async (_, noted, heard) => {
  await open({ noted, ...(heard && { heard: { version: 3, ...heard } }) });
  expect(buttons()).toEqual(['Put it in the new shop', 'Add another', 'Delete']);
  expect(foot().textContent).not.toMatch(/look at the screen|has to look|next entry goes on/);
  expect(foot().querySelectorAll('.ph-main')).toHaveLength(1);
});

it.each([['undo', { kind: 'undo', of: 'x' }], ['restore', { kind: 'restore', of: '3' }]] as const)('a wish without words of its own (%s) has nothing for another shop', async (_, more) => {
  for (const state of ['refused', 'set_aside', 'unsure', 'waiting'] as const) {
    const { unmount } = await open({ ...more, heard: { version: 3, state } }, {});
    expect(buttons(), state).toEqual(['Add another', 'Delete']);
    unmount();
  }
});

it.each([['a new record', {}, true], ['a change', { kind: 'edit', row }, false]] as const)('its words go to the new shop under another number, and only after the person read that there may be two: %s', async (_, more, whole) => {
  const { line, session } = await open({ ...more, heard: { version: 3, state: 'unsure' } }, whole ? maria : { name: 'Sample, Maria', address: '2 Way' });
  await user.click(page.getByRole('button', { name: 'Put it in the new shop' }));
  expect(session.mine().map((e) => e.id)).toEqual([ID]);
  await user.click(page.getByRole('button', { name: 'Save' }));
  await act(async () => undefined);
  expect(line.send).not.toHaveBeenCalled();
  // A change holds only some of the boxes, so the form asks for the others first.
  if (!whole) return;
  expect(document.querySelector('.ph-foot')).toRead(/It may be in already/);
  await user.click(await ripe('Save it again'));
  await vi.waitFor(() => expect(line.send).toHaveBeenCalledTimes(1));
  const [sent] = line.send.mock.calls[0] as [Mine];
  expect(sent).toMatchObject({ shopId: NEW, kind: 'add' });
  expect(sent.id).not.toBe(ID);
});
