// What the page still believes of the database's answers when the machine sends a new picture.
import type { JobInSnapshot } from '@1994/contract';
import { expect, it } from 'vitest';
import { atRest, jobOf, openNow, type Now } from '../../src/app/now';
import { customer } from '../../src/app/programs/sccv';
import { withPage } from '../../src/app/withPage';
import { initial } from '../../src/phone/page';

const job = (id: string, state: string) => ({ id, kind: 'add', state, stateVersion: 3 }) as JobInSnapshot;
const answers = new Map([job('a', 'unsure'), job('b', 'checking')].map((j) => [j.id, j]));
const page = { ...initial('s'), headRev: 7, eventNo: 5, needSnapshot: false };
const after = (before: Now['page'], next: object) => [...withPage({ ...atRest(true, [], 0), page: before, answers }, { ...page, ...next }, customer).answers!.keys()];

it.each([
  ['a message without a new picture', page, {}, ['a', 'b']],
  ['a new picture of the same book: what was on its way has gone on', page, { eventNo: 6 }, ['a']],
  ['another book', page, { headRev: 8, eventNo: 6 }, []],
  ['the first picture, also when its book has the number 0', null, { headRev: 0 }, []],
])('%s', (_, before, next, left) => {
  expect(after(before, next)).toEqual(left);
});

it.each([['the first picture', null], ['a picture of another book', page]])('what the database said last is not forgotten when an older word comes in %s', (_, before) => {
  const old = { ...page, headRev: 8, jobs: new Map([['a', job('a', 'saved')]]) };
  const undone = { ...job('a', 'undone'), stateVersion: 5 };
  const now = openNow({ ...atRest(true, [], 0), page: before, answers: new Map([['a', undone]]) });
  for (const eventNo of [6, 7]) {
    now.set(withPage(now.get(), { ...old, eventNo }, customer));
    expect(jobOf(now.get(), 'a')).toBeUndefined();
    // An answer that is just as old says nothing either.
    now.set({ answers: new Map([['a', job('a', 'saved')]]) });
    expect(jobOf(now.get(), 'a')).toBeUndefined();
  }
  now.set({ answers: new Map([['a', undone]]) });
  expect(jobOf(now.get(), 'a')).toEqual(undone);
});
