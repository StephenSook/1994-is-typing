// The real Rust checker on a real save. It needs `make wasm` first, so CI runs it beside that build: `pnpm --filter checker test:real`.
import { createRequire } from 'node:module';
import { expect, test } from 'vitest';
import { objectOf, pack } from '@1994/lambda/copy';
import { guarded } from '@1994/lambda/web';
import type { Rust } from '../../src/judge.ts';
import { work } from '../../src/work.ts';
import { bench, savedCustomer, shaOf } from '../saved.ts';

const rust = createRequire(import.meta.url)('../../../../crates/web/pkg-node/web.js') as Rust;

async function judged(change: (save: ReturnType<typeof savedCustomer>) => void = () => undefined) {
  const save = savedCustomer();
  change(save);
  save.draft.sha = shaOf(save.after);
  const b = bench(rust, save);
  const r = await guarded(() => work(b.post(), b.tools));
  return { status: r.statusCode, answer: JSON.parse(r.body), verdict: b.verdict(), save };
}

/** Where these letters stand in the table for the last time. */
function put(file: Uint8Array, old: string, now: string) {
  const at = Buffer.from(file).lastIndexOf(old, undefined, 'latin1');
  if (at < 0) throw Error(`${old} is not in the book`);
  file.set(Buffer.from(now, 'latin1'), at);
}

test('the real saved customer is accepted', async () => {
  const { status, answer, verdict, save } = await judged();
  expect({ status, answer }).toEqual({ status: 200, answer: { ok: true, receipt: save.draft } });
  expect(verdict).toMatchObject({ ok: true, parentSha: save.held.parentSha, sha: save.draft.sha });
});

test('the records go to the database by the fields of the form', async () => {
  const { verdict, save } = await judged();
  const values: Record<string, string> = { code: '23', ...(save.held.request.kind === 'add' && save.held.request.values) };
  expect(verdict?.records).toMatchObject({ added: [{ formId: 'customer', key: '23', values }], changed: [], deleted: [] });
  expect(verdict?.rowChanges).toMatchObject({ added: [{ file: 'CVBCLIEN.DBF', rowNumber: 23, after: { NOMCLI: values.name } }] });
  expect(verdict).toMatchObject({ otherRows: {}, grew: {} });
});

test('a real stored book with the wrong customer in it is refused', async () => {
  const { status, answer, verdict } = await judged(({ after }) => put(after['CVBCLIEN.DBF']!, 'SAMPLE, MARIA MACIEIRA', 'SAMPLE, MARTA MACIEIRA'));
  expect(status).toBe(200);
  expect(answer).toMatchObject({ ok: false, reasons: [{ code: 'found', about: 'name' }] });
  expect(verdict).toMatchObject({ ok: false });
});

test('a runner that lies about the wrong customer is refused too', async () => {
  const wrong = 'SAMPLE, MARTA MACIEIRA';
  const { answer } = await judged(({ after, draft }) => {
    put(after['CVBCLIEN.DBF']!, 'SAMPLE, MARIA MACIEIRA', wrong);
    if (draft.kind !== 'add') throw Error('an add');
    const hex = Buffer.from(wrong, 'latin1').toString('hex');
    Object.assign(draft.found, { name: wrong });
    Object.assign(draft.asked, { name: wrong });
    Object.assign(draft.screenReadback, { name: wrong });
    Object.assign(draft.foundBytes, { name: hex });
    Object.assign(draft.askedBytes, { name: hex });
  });
  expect(answer).toMatchObject({ ok: false, reasons: [{ code: 'asked' }] });
});

test('an old customer that changed beside the new one is refused', async () => {
  const { answer } = await judged(({ after }) => { after['CVBCLIEN.DBF']![2000]! ^= 1; });
  expect(answer.ok).toBe(false);
});

test('another book under the name of this hash is refused', async () => {
  const save = savedCustomer();
  const b = bench(rust, save);
  b.store.set(objectOf(save.held.request.shopId, save.draft.sha), pack(save.before));
  const r = await guarded(() => work(b.post(), b.tools));
  expect(JSON.parse(r.body).ok).toBe(false);
});

test('a head that is not the one in the database stops everything', async () => {
  const save = savedCustomer();
  save.held.parentSha = '0'.repeat(64);
  const b = bench(rust, save);
  expect((await guarded(() => work(b.post(), b.tools))).statusCode).toBe(500);
  expect(b.verdict()).toBeUndefined();
});

test('a save on another day than the one of its computer is refused', async () => {
  const save = savedCustomer();
  const b = bench(rust, save);
  const r = await guarded(() => work(b.post({ ...b.ask, machineDays: { start: '20270103', end: '20270103' } }), b.tools));
  expect(JSON.parse(r.body)).toMatchObject({ ok: false, reasons: [{ code: 'day' }] });
});
