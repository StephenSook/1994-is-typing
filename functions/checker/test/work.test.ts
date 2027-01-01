import { expect, test } from 'vitest';
import { objectOf } from '@1994/lambda/copy';
import { Refused } from '@1994/lambda/database';
import { guarded } from '@1994/lambda/web';
import type { Rust } from '../src/judge.ts';
import { work } from '../src/work.ts';
import { bench, machineDays, savedCustomer } from './saved.ts';

const save = savedCustomer();
const records = { added: [], changed: [], deleted: [] };
const raw = { added: [{ file: 'CVBCLIEN.DBF', rowNumber: 23 }], changed: [], deleted: [] };
const says = (result: unknown): Rust => ({ check: () => JSON.stringify(result) });
const good = says({ Ok: { parentSha: save.held.parentSha, sha: save.draft.sha, mapVersion: save.held.mapVersion, diff: {}, rowChanges: raw, records, otherRows: {}, grew: {}, deletedPlaces: ['a'], receipt: save.draft } });
const run = (b: ReturnType<typeof bench>, body?: unknown) => guarded(() => work(b.post(body), b.tools));

test('a good copy is written down with the version that was read', async () => {
  const b = bench(good, save);
  const r = await run(b);
  expect([r.statusCode, JSON.parse(r.body)]).toEqual([200, { ok: true, receipt: save.draft }]);
  expect(b.verdict()).toMatchObject({
    ok: true, parentRev: 0, sha: save.draft.sha, object: objectOf(save.held.request.shopId, save.draft.sha), objectVersion: 'v1',
    requestHash: save.held.requestHash, rowChanges: raw, records, otherRows: {}, grew: {}, deletedPlaces: ['a'], proof: save.draft,
  });
  expect(b.said.find((x) => x.name === 'write_check')?.args.machine_days).toEqual(machineDays);
});

test('Rust gets the parent, the new copy and the request from the database', async () => {
  let meta: Record<string, unknown> = {};
  let length = 0;
  const b = bench({ check: (m, bytes) => { meta = JSON.parse(m); length = bytes.length; return JSON.stringify({ Err: [] }); } }, save);
  await run(b);
  expect(meta.input).toMatchObject({ job: save.held.request, parentRev: 0, parentSha: save.held.parentSha, targetRev: null, machineDays, draft: save.draft });
  expect((meta.parent as unknown[]).length).toBe(save.held.manifest.bookFiles.length);
  const size = (files: Record<string, Uint8Array>) => Object.values(files).reduce((n, f) => n + f.length, 0);
  expect(length).toBe(size(save.before) + size(save.after));
});

test('a refusal is a verdict, with its reasons', async () => {
  const reasons = [{ code: 'found', about: 'name', why: 'another name' }];
  const b = bench(says({ Err: reasons }), save);
  expect(JSON.parse((await run(b)).body)).toEqual({ ok: false, reasons });
  expect(b.verdict()).toEqual({ ok: false, sha: save.draft.sha, object: objectOf(save.held.request.shopId, save.draft.sha), reasons });
});

test('a machine with a wrong secret reads nothing', async () => {
  const b = bench(good, save);
  let reads = 0;
  b.tools.call = async () => { throw new Refused(403, 'old_fence'); };
  b.tools.read = async () => { reads++; return null; };
  const r = await run(b);
  expect([r.statusCode, r.body, reads]).toEqual([403, '{"error":"old_fence"}', 0]);
});

test('a copy that is not there yet is no verdict', async () => {
  const b = bench(good, save);
  b.store.delete(objectOf(save.held.request.shopId, save.draft.sha));
  expect((await run(b)).statusCode).toBe(409);
  expect(b.verdict()).toBeUndefined();
});

test('a damaged copy of the machine is a bad verdict', async () => {
  const b = bench(good, save);
  b.store.set(objectOf(save.held.request.shopId, save.draft.sha), new Uint8Array([1, 2, 3]));
  expect(JSON.parse((await run(b)).body)).toMatchObject({ ok: false, reasons: [{ code: 'file' }] });
});

test('a damaged head is our fault, and the entry is not blamed', async () => {
  const cut = bench(good, save);
  cut.store.set(save.held.parentObject, new Uint8Array([1, 2, 3]));
  const other = bench(says({ Err: [{ code: 'parent', about: 'parentRev', why: 'differs' }] }), save);
  for (const b of [cut, other]) {
    expect((await run(b)).statusCode).toBe(500);
    expect(b.verdict()).toBeUndefined();
  }
});

test('a lost database is passed on as such, and no value reaches the answer', async () => {
  const b = bench(good, save);
  b.tools.call = async () => { throw new Refused(0, 'refused'); };
  expect((await run(b)).statusCode).toBe(503);
  b.tools.call = async () => { throw Error('SAMPLE, MARIA MACIEIRA'); };
  expect((await run(b)).body).toBe('{"error":"failed"}');
});

test('nonsense is refused before the database is asked', async () => {
  const b = bench(good, save);
  for (const body of [null, {}, { ...b.ask, fence: 0 }, { ...b.ask, more: 1 }, { ...b.ask, draft: { ...b.ask.draft, sha: 'x' } }]) {
    expect((await run(b, body)).statusCode).toBe(400);
  }
  expect((await guarded(() => work({ body: '{', requestContext: { http: { method: 'POST' } } }, b.tools))).statusCode).toBe(400);
  expect((await guarded(() => work({ requestContext: { http: { method: 'GET' } } }, b.tools))).statusCode).toBe(405);
  expect((await guarded(() => work({ body: ' '.repeat(300_000), requestContext: { http: { method: 'POST' } } }, b.tools))).statusCode).toBe(413);
  expect(b.said).toEqual([]);
});
