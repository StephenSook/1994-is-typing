import { expect, it } from 'vitest';
import { phone, waitingJob } from '../app/real-line';

it('a copy goes back in the shop and over the book that the person saw, and not over a newer one', async () => {
  const { open, opened, others, calls } = phone();
  const tab = open();
  await tab.is('busy');
  others.restore_copy = async ({ request_id }) => waitingJob({ id: String(request_id), kind: 'restore' });
  await tab.line.restore(2, 7, opened[0]!);
  expect(calls.filter(([name]) => name === 'restore_copy').map(([, body]) => body)).toEqual([expect.objectContaining({ rev: 2, expected_head: 7 })]);
  await expect(tab.line.restore(2, 7, '5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e77')).rejects.toThrow(/ended/);
  expect(calls.filter(([name]) => name === 'restore_copy')).toHaveLength(1);
  tab.line.close();
});
