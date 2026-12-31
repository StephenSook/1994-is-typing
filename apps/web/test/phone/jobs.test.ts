import { expect, it, vi } from 'vitest';
import { jobNumbers } from '../../src/phone/jobs';

it('same_tap_twice_is_one_job', () => {
  const next = vi.fn(() => crypto.randomUUID());
  const ids = jobNumbers(next);
  expect(next).not.toHaveBeenCalled();
  const first = ids.save();
  expect(ids.save()).toBe(first);
  expect(ids.retry()).toBe(first);
  expect(next).toHaveBeenCalledTimes(1);
  const used = new Set([first]);
  for (const action of ['add_another', 'keep_mine', 'undo', 'restore'] as const) {
    const id = ids.start(action);
    expect(used.has(id)).toBe(false);
    expect(ids.retry()).toBe(id);
    expect(ids.save()).toBe(id);
    used.add(id);
  }
});
