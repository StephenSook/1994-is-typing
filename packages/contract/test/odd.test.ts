// The odd cases of ../recorded/odd.json. Rust, Swift and Kotlin run the same list.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SCHEMAS, type SchemaName } from '../src/index.ts';

type Case = { name: string; schema: SchemaName; from: string; good: boolean; set?: Record<string, unknown>; drop?: string[] };
const root = join(import.meta.dirname, '../recorded');
const read = (file: string) => JSON.parse(readFileSync(join(root, file), 'utf8')) as Record<string, unknown>;
const cases = read('odd.json').cases as Case[];

/** {"repeat": x, "times": n} is x written n times, at any depth. */
const whole = (v: unknown): unknown => {
  if (typeof v !== 'object' || v === null) return v;
  if ('repeat' in v && 'times' in v) return String(v.repeat).repeat(Number(v.times));
  return Array.isArray(v) ? v.map(whole) : Object.fromEntries(Object.entries(v).map(([k, x]) => [k, whole(x)]));
};
function valueOf({ from, set = {}, drop = [] }: Case) {
  const { value } = read(from);
  const at = (path: string) => {
    const steps = path.split('.');
    const last = steps.pop()!;
    return [steps.reduce((v, step) => (v as Record<string, unknown>)[step], value) as Record<string, unknown>, last] as const;
  };
  for (const path of drop) { const [box, key] = at(path); Reflect.deleteProperty(box, key); }
  for (const [path, v] of Object.entries(set)) { const [box, key] = at(path); box[key] = whole(v); }
  return value;
}

it('walks all of them', () => expect(cases.length).toBeGreaterThanOrEqual(471));
it.each(cases)('$name', (c) => {
  const answer = SCHEMAS[c.schema].safeParse(valueOf(c));
  expect(answer.success, JSON.stringify(answer.error?.issues)).toBe(c.good);
  if (answer.success) expect(answer.data).toEqual(valueOf(c));
});
