// The short list of this phone, with an entry that a person has to decide about.
import type { JobInSnapshot } from '@1994/contract';
import { expect, it } from 'vitest';
import { atRest, openNow } from '../../src/app/now';
import { keepsUnsure } from '../../src/app/withPage';
import { openSession, type Mine } from '../../src/session';

const entry = (id: string): Mine => ({ id, kind: 'add', formId: 'customer', formVersion: 1, values: { name: 'Ana' }, send: { name: 'ANA' }, taken: true });
function setUp() {
  const kept = new Map<string, string>();
  const session = openSession(() => ({ lasting: true, getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: (k) => void kept.delete(k) }));
  session.remember(entry('one'));
  const now = openNow(atRest(true, session.mine(), 0));
  let version = 1;
  const is = (state: JobInSnapshot['state']) => { now.set({ answers: new Map([['one', { id: 'one', kind: 'add', state, stateVersion: version++ } as JobInSnapshot]]) }); keepsUnsure(session, now); };
  const after = (n: number) => { for (let i = 0; i < n; i++) session.remember(entry(`later ${version++}`)); return session.mine().some((m) => m.id === 'one'); };
  return { session, now, is, after };
}

it.each(['unsure', 'set_aside', 'conflict'] as const)('%s: it stays, however many come after it', (state) => {
  const { is, after, now } = setUp();
  is(state);
  expect(after(40)).toBe(true);
  expect(now.get().mine.find((m) => m.id === 'one')?.unsure).toBe(true);
});
it('saved: it goes when twelve others came', () => {
  const { is, after } = setUp();
  is('unsure'); is('saved');
  expect(after(11)).toBe(true);
  expect(after(1)).toBe(false);
});
it('a person saw it on the old screen: that is a decision too', () => {
  const { is, after, session } = setUp();
  is('unsure');
  session.mark('one', { noted: 'there' });
  is('unsure');
  expect(after(12)).toBe(false);
});
it('a line that says nothing about it changes nothing', () => {
  const { is, after, session, now } = setUp();
  is('unsure');
  now.set({ answers: new Map() });
  keepsUnsure(session, now);
  expect(after(12)).toBe(true);
});
