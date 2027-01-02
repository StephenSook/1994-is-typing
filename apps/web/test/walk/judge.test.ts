// The judge of the walks is judged too: a log that no good page can have, written by hand.
import { expect, it } from 'vitest';
import { wrong } from './judge';
import type { Log } from './world';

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
