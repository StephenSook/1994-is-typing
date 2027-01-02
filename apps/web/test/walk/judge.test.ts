// The judge of the walks is judged too: a log that no good page can have, written by hand.
import { expect, it } from 'vitest';
import { history, unasked, wrong } from './judge';
import type { Log, Wild } from './world';

it.each([[20, undefined], [40, 'saved without a line']])('a line says something again after %i silent seconds, and plain Saved stands there: %s', (silent, says) => {
  const [id, shopId, born] = ['a', 's', Date.now() - 42000];
  const job = { id, shopId, kind: 'add', state: 'saved', stateVersion: 4, rightsVersion: 1 };
  const msg = (at: number, e: object): Log => ({ t: 'msg', at, line: 1, born, gap: false, e });
  const log: Log[] = [
    msg(born + 100, { t: 'snapshot', rightsVersion: 1, jobs: [job] }),
    { t: 'ask', n: 1, at: born + 500, id }, { t: 'answer', n: 1, at: born + 900, asked: born + 500, id, job },
    msg(born + 1000, { t: 'here' }), msg(born + 1000 + silent * 1000, { t: 'here' }),
  ];
  expect(wrong(log, id, { key: 'saved' })).toBe(says);
});

it.each(['a question', 'a sending'])('the shop has no such entry, and then the answer to %s from before that comes: it says nothing about the entry that went again', (what) => {
  const [id, shopId, born] = ['a', 's', Date.now() - 42000];
  const job = (state: string, stateVersion: number) => ({ id, shopId, kind: 'add', state, stateVersion, rightsVersion: 1 });
  const ask = (n: number, at: number): Log => ({ t: 'ask', n, at: born + at, id });
  const answer = (n: number, asked: number, at: number, of: Wild): Log => ({ t: 'answer', n, at: born + at, asked: born + asked, id, job: of });
  const old = job('undone', 5);
  const log: Log[] = [
    ask(1, 0), ask(2, 26000), { t: 'none', n: 2, at: born + 26100, asked: born + 26000, id },
    { t: 'msg', at: born + 30000, line: 1, born: born + 29900, gap: false, e: { t: 'snapshot', rightsVersion: 1, jobs: [job('saved', 4)] } },
    what === 'a question' ? answer(1, 0, 31000, old) : { t: 'msg', at: born + 31000, line: 0, sent: 0, gap: false, e: { t: 'job', ...old } },
    ask(3, 32000), answer(3, 32000, 32100, job('saved', 4)), { t: 'msg', at: born + 41000, line: 1, born: born + 29900, gap: false, e: { t: 'here' } },
  ];
  expect(wrong(log, id, { key: 'saved' })).toBe(undefined);
});

it.each([
  ['it left after the old answer', 45000, [], true],
  ['it left before the old answer came', 30000, [], false],
  ['a person said yes after that', 45000, [5], false],
  ['the yes was before that, and nobody had heard of it then', 45000, [3], true],
])('the shop said that it has no such entry, an old answer said that it had it, and the entry went again: %s', (_, left, yeses, fault) => {
  const [id, born] = ['a', Date.now() - 60000];
  const log: Log[] = [
    { t: 'ask', n: 1, at: born, id }, { t: 'ask', n: 2, at: born + 26000, id }, { t: 'none', n: 2, at: born + 26100, asked: born + 26000, id },
    { t: 'offline', at: born + 28000 },
    { t: 'answer', n: 1, at: born + 40000, asked: born, id, job: { id, shopId: 's', kind: 'add', state: 'saved', stateVersion: 4, rightsVersion: 1 } },
  ];
  expect(unasked(log, { id, sent: left > 40000 ? 5 : 4, at: born + left }, yeses)).toBe(fault);
});

it('a person who was told that the shop had it said yes, and then a still older answer comes: the next sending needs a yes of its own', () => {
  const [id, born] = ['a', Date.now() - 90000];
  const job = { id, shopId: 's', kind: 'add', state: 'saved', stateVersion: 4, rightsVersion: 1 };
  const log: Log[] = [
    { t: 'ask', n: 1, at: born, id }, { t: 'msg', at: born + 1000, line: 1, born, gap: false, e: { t: 'job', ...job } }, { t: 'end', at: born + 2000, line: 1 },
    { t: 'ask', n: 2, at: born + 26000, id }, { t: 'none', n: 2, at: born + 26100, asked: born + 26000, id },
    { t: 'offline', at: born + 28000 }, { t: 'answer', n: 1, at: born + 40000, asked: born, id, job },
  ];
  expect([unasked(log, { id, sent: 6, at: born + 39000 }, [5]), unasked(log, { id, sent: 7, at: born + 45000 }, [5])]).toEqual([false, true]);
  expect(unasked(log, { id, sent: 7, at: born + 45000 }, [5, 7])).toBe(false);
});

it('a slow answer of a shop that is over says nothing about the one that came after it', () => {
  const at = Date.now() - 5000;
  const picture = (line: number, shopId: string, when: number): Log => ({ t: 'msg', at: when, line, born: when - 100, gap: false, e: { t: 'snapshot', shopId, rightsVersion: 1, jobs: [] } });
  const log: Log[] = [picture(1, 'old', at), picture(2, 'new', at + 1000), { t: 'msg', at: at + 2000, line: 0, sent: 0, gap: false, e: { t: 'job', id: 'a', shopId: 'old', state: 'waiting', stateVersion: 1, rightsVersion: 5 } }];
  expect(history(log, 'a')).toMatchObject({ confirmed: at + 1000, version: 0, heard: [] });
});
