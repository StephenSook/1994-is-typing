// The Gatekeeper, the checker and the real tables together. It needs PostgreSQL 17 and `make wasm`: `pnpm --filter gatekeeper test:real`.
import { createRequire } from 'node:module';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GuestShop, JobInSnapshot, RecordRow } from '@1994/contract';
import type { Rust } from '../../../checker/src/judge.ts';
import { cloud, database, walk, type Database } from './walk.ts';

const rust = createRequire(import.meta.url)('../../../../crates/web/pkg-node/web.js') as Rust;
let db: Database;
beforeAll(async () => { db = await database(); }, 60_000);
afterAll(() => db.stop());

test('the entry of a guest becomes Saved, and only at the very end', async () => {
  const w = await walk(db, rust);
  // The page reads each answer with these parsers.
  GuestShop.parse(w.guest);
  const job = (answer: unknown) => {
    const { shopId, rightsVersion, ...rest } = answer as Record<string, unknown>;
    expect([shopId, rightsVersion]).toEqual([w.guest.shopId, 1]);
    return JobInSnapshot.parse(rest);
  };
  expect(job(w.sent)).toMatchObject({ state: 'waiting', queuePosition: 0 });
  expect(w.doors.map((d) => d.status)).toEqual([202, 202, 200]);
  expect(w.c.started.length).toBe(1);
  expect(w.open).toMatchObject({ source: 'aws', sees: 'everything' });
  expect(w.job).toMatchObject({ jobId: w.request.id, attempt: 1, parentRev: 0 });
  expect(w.early).toEqual({ status: 409, body: { error: 'no_copy' } });
  expect(await w.read()).toMatchObject({ state: 'checking' });
  expect(w.checked).toMatchObject({ status: 200, body: { ok: true } });
  expect(await w.read()).toMatchObject({ state: 'checking' });
  await w.publish();
  const saved = job(await w.read());
  expect(saved).toMatchObject({ state: 'saved', receipt: { rev: 1, kind: 'add', rowsBefore: 22, rowsAfter: 23 } });
  // The number that the program picked: nobody asked for it, and here it is from the screen and from the file.
  expect(saved.receipt?.fields[0]).toEqual({ key: 'code', shown: '23', found: '23' });
  expect(saved.receipt).toMatchObject({ changedRowKey: '23', file: 'CVBCLIEN.DBF', hidden: [] });
  // The records of the start stand in revision 0.
  expect(RecordRow.array().parse(await w.find('ABACATE'))).toMatchObject([{ key: '1', rev: 0, copy: db.sha }]);
  expect(RecordRow.array().parse(await w.find('MARIA'))).toMatchObject([{ key: '23', rev: 1, copy: w.draft.sha, values: { code: '23', name: 'SAMPLE, MARIA MACIEIRA' } }]);
});

test('a machine with the wrong secret gets no address, no check and no job', async () => {
  const c = cloud(db, rust);
  const guest = (await c.visitor('open_guest_shop', {})) as { shopId: string; guestCredential: string };
  await c.gate('/door', { contract: 1, ...{ shopId: guest.shopId, guestCredential: guest.guestCredential } });
  const false_ = { shopId: guest.shopId, fence: 1, secret: 'f'.repeat(64), runner: 1 };
  expect((await c.gate('/copy', { ...false_, read: db.object })).status).toBe(403);
  await expect(c.visitor('claim_next', { shop_id: guest.shopId, fence: 1, secret: false_.secret, runner: 1 })).rejects.toMatchObject({ status: 403 });
});

test('a visitor cannot call what is for our Lambdas', async () => {
  const c = cloud(db, rust);
  for (const [name, args] of [['open_work', { caller_key: db.gatekeeper }], ['present_machine', { shop_id: '00000000-0000-4000-8000-000000000001', caller_key: db.gatekeeper }]] as const) {
    await expect(c.visitor(name, args)).rejects.toMatchObject({ status: 403 });
  }
});
