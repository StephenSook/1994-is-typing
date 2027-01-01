import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SCHEMAS, type SchemaName, CloudJob, JobAnswer, LiveEvent, Receipt } from '../src/index.ts';

const root = join(import.meta.dirname, '../recorded');
type Example = { schema: SchemaName; why?: string; value: unknown };
const load = (dir: string) => readdirSync(join(root, dir)).filter((f) => f.endsWith('.json')).map((f) => ({ name: `${dir}/${f}`, ...(JSON.parse(readFileSync(join(root, dir, f), 'utf8')) as Example) }));
const good = ['events', 'requests', 'shapes'].flatMap(load);
const bad = load('bad');

describe('good examples', () => {
  it.each(good)('$name is accepted and comes back the same', ({ schema, value }) => {
    const r = SCHEMAS[schema].safeParse(value);
    expect(r.error?.issues ?? []).toEqual([]);
    expect(r.data).toEqual(value);
  });
  it('there is one for every schema', () => {
    const have = new Set(good.map((g) => g.schema));
    expect(Object.keys(SCHEMAS).filter((s) => !have.has(s as SchemaName))).toEqual([]);
  });
});

describe('bad examples', () => {
  it('there are enough of them', () => expect(bad.length).toBeGreaterThanOrEqual(25));
  it.each(bad)('$name is refused: $why', ({ schema, value }) => {
    const issues = SCHEMAS[schema].safeParse(value).error?.issues ?? [];
    expect(issues.length).toBeGreaterThan(0);
    if (process.env.SHOW_BAD) console.warn(issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(' | '));
  });
});

const by = (n: string) => structuredClone(good.find((g) => g.name === n)!.value) as Record<string, unknown>;

// Only an answer of the database proves, so only there saved needs its receipt. The line may leave it out.
it('saved_answer_without_receipt_is_rejected', () => {
  const [answer, event] = [by('shapes/job-answer.json'), by('events/job-saved.json')];
  expect([JobAnswer.safeParse(answer).success, LiveEvent.safeParse(event).success]).toEqual([true, true]);
  delete answer.receipt;
  delete event.receipt;
  expect([JobAnswer.safeParse(answer).success, LiveEvent.safeParse(event).success]).toEqual([false, true]);
});

it('asked_not_equal_found_is_rejected', () => {
  const r = by('shapes/receipt-add.json') as { found: Record<string, string> };
  expect(Receipt.safeParse(r).success).toBe(true);
  r.found.phone = '4045550109';
  expect(Receipt.safeParse(r).error?.issues[0]?.path).toEqual(['found', 'phone']);
});

it('SCCV shows the generated key and accounts for every submitted value', () => {
  const job = CloudJob.parse(by('requests/sccv-customer.json'));
  const full = Receipt.parse(by('shapes/sccv-receipt.json'));
  const flow = JSON.parse(readFileSync(join(root, 'flows/sccv-add-customer.json'), 'utf8')) as { value: unknown[] };
  const saved = LiveEvent.parse(flow.value.at(-1));
  if (job.kind !== 'add' || full.kind !== 'add' || saved.t !== 'job' || saved.state !== 'saved') throw Error('expected a saved add');
  expect(saved.id).toBe(job.id);
  expect(full.jobId).toBe(job.id);
  expect(job.values).not.toHaveProperty('code');
  // The form has N for the group, and the database writes it into the stored request.
  expect(job.values).not.toHaveProperty('group');
  const stored = { ...job.values, group: 'N' };
  expect(full.asked).toEqual(stored);
  expect([full.changedRowKey, full.fileRowKey, full.screenRowKey]).toEqual(['23', '23', '23']);
  const view = saved.receipt!;
  expect(view.fields).toHaveLength(Object.keys(stored).length + 1);
  expect(view.fields.filter(f => f.key === 'code')).toEqual([{ key: 'code', shown: '23', found: '23' }]);
  for (const [key, value] of Object.entries(stored)) {
    expect(view.fields.find(f => f.key === key)).toMatchObject({ asked: value, found: value });
  }
});
