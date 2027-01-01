import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { ReceiptDraft } from '../src/index.ts';

type Case = { name: string; value: Record<string, unknown> };
const { cases } = JSON.parse(readFileSync(join(import.meta.dirname, '../recorded/drafts.json'), 'utf8')) as { cases: Case[] };
const LISTS = ['asked', 'screenReadback', 'found', 'askedBytes', 'foundBytes'];

it('there is an add, an edit and an undo of five programs', () => {
  expect(cases.length).toBe(15);
  for (const kind of ['add', 'edit', 'undo']) expect(cases.filter((c) => c.value.kind === kind).length).toBe(5);
});

it.each(cases)('the draft of the checker is accepted and comes back the same: $name', ({ value }) => {
  const read = ReceiptDraft.safeParse(value);
  expect(read.error?.issues ?? []).toEqual([]);
  expect(read.data).toEqual(value);
});

it('the number that the program picked stands in the three row keys, and in no list', () => {
  const { value } = cases.find((c) => c.name === 'S.C.C.V., add')!;
  expect([value.changedRowKey, value.fileRowKey, value.screenRowKey]).toEqual(['23', '23', '23']);
  for (const list of LISTS) expect(value[list]).not.toHaveProperty('code');
  // A key that only some of the lists have, or that is another one on the screen, is no proof.
  expect(ReceiptDraft.safeParse({ ...value, found: { ...(value.found as object), code: '23' } }).success).toBe(false);
  expect(ReceiptDraft.safeParse({ ...value, screenReadback: { ...(value.screenReadback as object), code: '23' } }).success).toBe(false);
  expect(ReceiptDraft.safeParse({ ...value, screenRowKey: '24' }).success).toBe(false);
});
