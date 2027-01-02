import { expect, test } from 'vitest';
import { calls, Refused } from '../src/database.ts';

const saying = (error: { code?: string; details?: unknown } | null, status?: number, data: unknown = null) =>
  calls({ rpc: async () => ({ data, error, status }) });

test('an answer is passed on, also when it is null', async () => {
  expect(await saying(null, 200, { a: 1 })('x', {})).toEqual({ a: 1 });
  expect(await saying(null, 200)('x', {})).toBeNull();
});

test('only our own words leave this place', async () => {
  const why = async (error: { details?: unknown }, status?: number) =>
    saying(error, status)('x', {}).then(() => null, (e: Refused) => [e.status, e.word, e.passing]);
  expect(await why({ details: 'not_held' }, 409)).toEqual([409, 'not_held', false]);
  expect(await why({ details: 'Key (name)=(SAMPLE, MARIA) already exists.' }, 409)).toEqual([409, 'refused', false]);
  expect(await why({}, 503)).toEqual([503, 'refused', true]);
  expect(await why({}, undefined)).toEqual([0, 'refused', true]);
});
