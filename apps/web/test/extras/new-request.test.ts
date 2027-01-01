import type { RecordRow } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import type { Mine } from '../../src/session';
import { mine } from '../app/open-page';
import { phone, waitingJob } from '../app/real-line';

const HASH = 'a'.repeat(64);
const row: RecordRow = { rev: 5, formId: 'customer', key: '923', rowVersion: 2, hash: HASH, values: { name: 'SAMPLE, MARIA' }, copy: HASH };
const YESTERDAY = Date.now() - 24 * 3600_000;

it('"Keep mine" is a new request of now, and asking again about the same one keeps its time', async () => {
  const { open, opened, others, database } = phone();
  const tab = open();
  await tab.is('busy');
  const old: Mine = mine({ address: '2 Way' }, { kind: 'edit', shopId: opened[0], taken: true, at: YESTERDAY, row: { key: '923', rowVersion: 1, seenHash: HASH }, was: row.values });
  tab.session.remember(old);
  others.find_records = async () => [row];
  const answers = [() => { throw { status: 503 }; }, (id: string) => waitingJob({ id, kind: 'edit' })];
  others.keep_mine = async ({ request_id }) => answers.shift()!(String(request_id));
  database.read_job = async () => null;
  const began = Date.now();
  await expect(tab.line.keepMine(old)).rejects.toBeTruthy();
  const first = tab.session.mine().find((e) => e.id !== old.id)!;
  expect(first.at).toBeGreaterThanOrEqual(began);
  await vi.waitFor(() => expect(Date.now()).toBeGreaterThan(first.at!));
  const id = await tab.line.keepMine(old);
  expect(tab.session.mine().find((e) => e.id === id)).toMatchObject({ id: first.id, at: first.at });
  expect(tab.session.mine().find((e) => e.id === old.id)!.at).toBe(YESTERDAY);
  tab.line.close();
});
