// What the page still believes of each entry when the machine sends a new picture that does not name it.
import type { JobAnswer, JobInSnapshot } from '@1994/contract';
import { expect, it } from 'vitest';
import { initial } from '../../src/phone/page';
import { answer as told, receive, reconnect, type Page } from '../../src/phone/store';
import { snapshot } from '../phone/recorded';

const job = (id: string, state: string, stateVersion = 3) => ({ id, kind: 'add', state, stateVersion }) as JobInSnapshot;
const answer = (page: Page, one: JobInSnapshot) => told(page, { shopId: page.shopId, rightsVersion: 1, ...one } as JobAnswer);
/** The book at version 7. The database said of one that nobody could tell, and of the other that it was being checked. */
const page = [job('a', 'unsure'), job('b', 'checking')].reduce<Page>(answer, { ...initial(snapshot.shopId), fence: 1, seq: 1, headRev: 7, toldRev: 7, eventNo: 5, needSnapshot: false });
const picture = (seq: number, headRev: number, jobs: JobInSnapshot[] = []) => ({ ...snapshot, fence: 1, seq, headRev, eventNo: 5 + seq, jobs });
/** The ones that are still on the page, and how far the others were. */
const left = ({ jobs, book }: Page) => [[...jobs.keys()], [...book].filter(([id]) => !jobs.has(id)).map(([id, { version }]) => [id, version])];

it('of the same book: what was over stays, and what was on its way has gone on', () => {
  expect(left(receive(page, picture(2, 7), 0))).toEqual([['a'], [['b', 3]]]);
  expect(left(receive(reconnect(page), { ...picture(1, 7), eventNo: 6 }, 0))).toEqual([['a'], [['b', 3]]]);
});

it('of a later book: nothing stays but how far each one was', () => {
  expect(left(receive(page, picture(2, 8), 0))).toEqual([[], [['a', 3], ['b', 3]]]);
});

it('the first picture of a page that was told of nothing, also when its book has the number 0', () => {
  const first = receive(answer(initial(snapshot.shopId), job('b', 'checking')), picture(1, 0), 0);
  expect(left(first)).toEqual([[], [['b', 3]]]);
});

it.each(['record', 'undo'])('a book that went on before the line broke is a later one, although its number was heard: %s', (what) => {
  const base = { shopId: snapshot.shopId, fence: 1, seq: 2 };
  const heard = what === 'record'
    ? receive(page, { ...base, t: 'record', rev: 8 } as never, 0)
    : receive(page, { ...base, t: 'job', headRev: 8, ...job('c', 'saved', 4), kind: 'undo' } as never, 0);
  expect(heard.headRev).toBe(8);
  const back = receive(reconnect(heard), { ...picture(1, 8), eventNo: 9 }, 0);
  expect(back.jobs.has('a')).toBe(false);
});

it('what the database said last is not forgotten when an older word comes in a picture', () => {
  const undone = answer(page, job('a', 'undone', 5));
  let next = receive(undone, picture(2, 8, [job('a', 'saved')]), 0);
  expect(next.jobs.get('a')).toMatchObject({ state: 'undone', stateVersion: 5 });
  next = receive(next, picture(3, 9), 0);
  expect(next.jobs.has('a')).toBe(false);
  // An answer that is just as old as the picture says nothing either.
  expect(answer(next, job('a', 'saved')).jobs.has('a')).toBe(false);
  expect(answer(next, job('a', 'undone', 5)).jobs.get('a')?.state).toBe('undone');
});
