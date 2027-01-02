// Which boxes a request has to hold. Rust runs the same list.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { AddJob, Form, type Role, requestProblems } from '../src/index.ts';

type Case = { name: string; kind: 'add' | 'edit'; role: Role; put?: Record<string, string>; drop?: string[]; form?: object; hiddenFor?: Record<string, Role[]>; good: boolean };
const read = (path: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../../..', path), 'utf8')) as Record<string, unknown>;
const cases = read('packages/contract/recorded/intake.json').cases as Case[];
const { values, ...job } = read('packages/contract/recorded/requests/sccv-customer.json').value as Record<string, unknown>;
const form = Form.parse(read('programs/sccv/form.json'));

it('walks all of them', () => expect(cases.length).toBeGreaterThanOrEqual(28));
it.each(cases)('$name', ({ kind, role, put, drop = [], form: other, hiddenFor = {}, good }) => {
  const held = Object.fromEntries(Object.entries({ ...(values as object), ...put }).filter(([key]) => !drop.includes(key)));
  const editsRow = { key: '23', rowVersion: 1, seenHash: '0'.repeat(64) };
  const asked = AddJob.safeParse({ job: { ...job, ...other, kind, values: held, ...(kind === 'edit' && { editsRow }) } });
  const shown = { ...form, fields: form.fields.map((f) => ({ ...f, hiddenFor: hiddenFor[f.key] ?? f.hiddenFor })) };
  const problems = asked.success ? requestProblems(asked.data.job, shown, role) : asked.error.issues;
  expect(problems.length === 0, JSON.stringify(problems)).toBe(good);
});
it('no other kind fills a form', () => {
  const desk = { ...job, kind: 'desk', sessionId: 'a' } as unknown as AddJob['job'];
  expect(requestProblems(desk, form, 'owner')).toHaveLength(1);
});
