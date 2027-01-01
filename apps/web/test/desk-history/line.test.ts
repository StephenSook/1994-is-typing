import { describe, expect, it, vi } from 'vitest';
import { ID } from '../app/open-page';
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

describe('an answer about the power belongs to one cut of one shop', () => {
  /** The gate, where the test says when each answer comes. */
  const gate = () => {
    const answers = new Map<string, (state: string) => void>();
    const given = vi.fn((url: string) => {
      if (url.endsWith('/cut')) return Promise.resolve(Response.json({ cutId: `0000000${given.mock.calls.filter(([u]) => u.endsWith('/cut')).length}-0000-4000-8000-000000000000` }, { status: 202 }));
      const cutId = url.split('/').at(-1)!;
      return new Promise<Response>((done) => answers.set(cutId[7]!, (state) => done(Response.json({ cutId, state }))));
    });
    return { given, answer: async (cut: string, state: string) => { await vi.waitFor(() => expect(answers.has(cut)).toBe(true)); answers.get(cut)!(state); await new Promise((done) => { setTimeout(done, 20); }); } };
  };
  it('an older one is dropped', async () => {
    const { given, answer } = gate();
    const { open } = phone({ cut: given });
    const tab = open();
    await tab.is('busy');
    void tab.line.cut('before_copy', ID);
    await vi.waitFor(() => expect(given).toHaveBeenCalledTimes(2));
    void tab.line.cut();
    await answer('2', 'ready');
    expect(tab.now.get().cut).toBe('ready');
    await answer('1', 'stopped');
    expect(tab.now.get()).toMatchObject({ cut: 'ready', when: 'now' });
    tab.line.close();
  });
  it('the next shop hears nothing of the cut before it', async () => {
    const { given, answer } = gate();
    const { open } = phone({ cut: given });
    const tab = open();
    await tab.is('busy');
    void tab.line.cut();
    await vi.waitFor(() => expect(given).toHaveBeenCalledTimes(2));
    await tab.end();
    tab.line.again();
    await tab.is('busy');
    expect(tab.now.get().cut).toBeUndefined();
    await answer('1', 'stopped');
    expect(tab.now.get().cut).toBeUndefined();
    tab.line.close();
  });
});
