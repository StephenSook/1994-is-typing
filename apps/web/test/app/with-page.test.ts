// What the page still believes of each entry when the machine sends a new picture that does not name it.
import type { JobInSnapshot } from '@1994/contract';
import { expect, it } from 'vitest';
import { initial } from '../../src/phone/page';
import { receive, reconnect, type Page } from '../../src/phone/store';
import { answered, snapshot } from '../phone/recorded';

const job = (id: string, state: string, stateVersion = 3) => ({ id, kind: 'add', state, stateVersion }) as JobInSnapshot;
const answer = (page: Page, one: JobInSnapshot) => answered(page, one, { fits: true });
/** The book at version 7. The database said of one that nobody could tell, and of the other that it was being typed. */
const page = [job('a', 'unsure'), job('b', 'typing')].reduce<Page>(answer, { ...initial(snapshot.shopId), fence: 1, seq: 1, headRev: 7, eventNo: 5, live: true, needSnapshot: false });
const picture = (seq: number, headRev: number, jobs: JobInSnapshot[] = []) => ({ ...snapshot, fence: 1, seq, headRev, eventNo: 5 + seq, jobs });
/** What the page says of each one, and about which ones it asks. */
const left = ({ jobs, asks }: Page) => [[...jobs].map(([id, { state, stateVersion }]) => [id, state, stateVersion]), [...asks]];
const ASKED = [[['a', 'unsure', 3], ['b', 'checking', 3]], ['a', 'b']];

it.each([['the same', 7], ['a later', 8]])('of %s book: what was over stays, what was on its way is not in the line any more, and both are asked about', (_, headRev) => {
  expect(left(receive(page, picture(2, headRev), 0))).toEqual(ASKED);
  expect(left(receive(reconnect(page), { ...picture(1, headRev), eventNo: 6 }, 0))).toEqual(ASKED);
});

it('the first picture of a page that was told of nothing, also when its book has the number 0', () => {
  const first = receive(answer(initial(snapshot.shopId), job('b', 'typing')), picture(1, 0), 0);
  expect(left(first)).toEqual([[['b', 'checking', 3]], ['b']]);
});

it('only an answer ends the question that a picture left', () => {
  const asked = receive(page, picture(2, 8), 0);
  const heard = receive(asked, { t: 'job', shopId: snapshot.shopId, fence: 1, seq: 3, headRev: 8, ...job('a', 'unsure') } as never, 0);
  expect(heard.asks.has('a')).toBe(true);
  expect(answer(heard, job('a', 'unsure')).asks.has('a')).toBe(false);
});

it('what the database said last is not forgotten when an older word comes in a picture', () => {
  const undone = answer(page, job('a', 'undone', 5));
  let next = receive(undone, picture(2, 8, [job('a', 'saved')]), 0);
  expect(next.jobs.get('a')).toMatchObject({ state: 'undone', stateVersion: 5 });
  next = receive(next, picture(3, 9), 0);
  expect(next.jobs.get('a')).toMatchObject({ state: 'undone', stateVersion: 5 });
  // An answer that is older says nothing either.
  expect(answered(next, job('a', 'saved'), { late: true, fits: true }).jobs.get('a')?.state).toBe('undone');
  expect(answer(next, job('a', 'undone', 5)).proofs.get('a')).toMatchObject({ plain: true });
});
