// The database can know more than the live line does. Then every part of the page says the newer thing, and while the page
// waits for a new picture of the shop no part of it says Saved.
import { act, fireEvent, screen, within } from '@testing-library/react';
import type { JobAnswer, JobInSnapshot } from '@1994/contract';
import { beforeEach, expect, it } from 'vitest';
import { atRest, openNow, savedBy, type Now } from '../../src/app/now';
import { phasesOf } from '../../src/app/phases';
import { sccv } from '../../src/app/programs/sccv';
import { hear } from '../../src/app/sounds';
import { statusOf } from '../../src/app/usePhone';
import { newReceipt, papersOf, receiptIds } from '../../src/desk/roomFacts';
import { job, machine, receiptFor, snapshot } from '../../src/draft-assets/recorded';
import { copiesOf } from '../../src/look/desktop/copies';
import { emptyDesk } from '../../src/look/desktop/idle';
import { answer as said, lost } from '../../src/phone/store';
import { loadWords } from '../../src/words';
import { ID, mine, openPage } from '../app/open-page';

const words = await loadWords('en');
const receipt = receiptFor(ID, mine().send);
const answer = (state: 'undone' | 'saved' | 'typing', more: Partial<JobInSnapshot> = {}) => ({ id: ID, kind: 'add', state, stateVersion: 9000, ...more, shopId: '', rightsVersion: 1 }) as JobAnswer;
const answered = (store: ReturnType<typeof openNow>, one: JobAnswer) => store.set({ page: said(store.get().page!, { ...one, shopId: store.get().page!.shopId }) });
const ring = (before: Now, after: Now) => {
  const played: string[] = [];
  hear(before, after, { play: (name) => { played.push(name); }, typed: () => undefined, machine: () => undefined });
  return played;
};

function shop() {
  const store = openNow({ ...atRest(true, [], 0), link: 'open', mine: [mine()] });
  return { store, say: machine(store), said: () => statusOf(store.get(), ID, words, sccv).key };
}

const size = (width: number, height: number) => act(() => { Object.assign(window, { innerWidth: width, innerHeight: height }); window.dispatchEvent(new Event('resize')); });
beforeEach(() => size(1440, 900));

it('an entry that the database calls undone is undone everywhere', () => {
  const { store, say, said } = shop();
  say(snapshot(), job(ID, 'saved', { receipt }));
  const before = store.get();
  expect([said(), newReceipt(before, new Set())?.jobId, phasesOf(before, ID).get('name')]).toEqual(['saved', ID, 'matched']);
  answered(store, answer('undone'));
  const now = store.get();
  expect(said()).toBe('undone');
  expect(newReceipt(now, new Set())).toBeUndefined();
  expect([...receiptIds(now)]).toEqual([]);
  expect([...phasesOf(now, ID).values()]).not.toContain('matched');
  expect(savedBy(now, before.page!.jobs.get(ID))).toBeUndefined();
  expect(ring(before, now)).toEqual([]);
});

it('an entry that only the database knows is in the line, on the spike and in the files', () => {
  const { store, say, said } = shop();
  say(snapshot(), job(ID, 'waiting'));
  answered(store, answer('typing'));
  expect([papersOf(store.get()), emptyDesk(store.get(), []), store.get().page!.jobs.get(ID)?.state]).toEqual([1, false, 'typing']);
  const before = store.get();
  answered(store, answer('saved', { stateVersion: 9001, receipt: { ...receipt, rev: 1 } }));
  expect([said(), papersOf(store.get()), copiesOf(store.get()).length, emptyDesk(store.get(), [])]).toEqual(['saved', 0, 1, true]);
  expect(ring(before, store.get())).toEqual(['saved']);
});

it('after something was lost nothing says Saved', () => {
  const { store, say, said } = shop();
  say(snapshot(), job(ID, 'saved', { receipt }));
  store.set({ page: { ...lost(store.get().page!), needSnapshot: true } });
  const now = store.get();
  expect(said()).toBe('refreshing');
  expect(savedBy(now, now.page!.jobs.get(ID))).toBeUndefined();
  expect([newReceipt(now, new Set()), copiesOf(now).length, phasesOf(now, ID).size]).toEqual([undefined, 0, 0]);
});

it('the desk and the phone say the same word in the same moment', async () => {
  const { hear: tell, container, store } = await openPage({ entries: [mine()] });
  await tell(job(ID, 'typing'), job(ID, 'saved', { receipt }));
  await act(async () => fireEvent.click(container.querySelector('.last button')!));
  const line = screen.getByRole('region', { name: 'The line' });
  const both = () => [container.querySelector('.answer')!.getAttribute('data-key'), line.querySelector('[data-state]')!.getAttribute('data-state')];
  expect(both()).toEqual(['saved', 'saved']);
  await act(async () => store.set({ page: { ...lost(store.get().page!), needSnapshot: true } }));
  expect(both()).toEqual(['refreshing', 'refreshing']);
  await act(async () => store.set({ page: said({ ...store.get().page!, needSnapshot: false }, { ...answer('undone'), shopId: store.get().page!.shopId }) }));
  expect(both()).toEqual(['undone', 'undone']);
  expect(within(line).queryByText(/^Saved/)).toBeNull();
});
