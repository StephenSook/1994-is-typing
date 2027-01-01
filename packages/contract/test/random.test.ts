// 5,000 messages that a small change made odd. TypeScript gives each one a yes or a no, recorded/random.json keeps it, and Rust has to say the same.
// After a change of the rules write the file again: WRITE_RANDOM=1 pnpm exec vitest run test/random.test.ts
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fromText, SCHEMAS, type SchemaName } from '../src/index.ts';

const HOW_MANY = 5000;
const root = join(import.meta.dirname, '../recorded');
const file = join(root, 'random.json');
/** Only the web page reads these three, so Rust has no type to compare. */
const WEB_ONLY = new Set<string>(['CutRequest', 'CutAnswer', 'CutStatus']);
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** A place in the example, and the text that stands there from now on. '' takes the place out. ~201:x is x written 201 times, as a JSON text. */
type Change = [path: string, text: string];
type Case = [example: string, good: 0 | 1, ...changes: Change[]];

const examples = ['events', 'requests', 'shapes'].flatMap((dir) => readdirSync(join(root, dir)).sort().map((name) => {
  const { schema, value } = JSON.parse(readFileSync(join(root, dir, name), 'utf8')) as { schema: SchemaName; value: Json };
  return { name: `${dir}/${name}`, schema, value };
})).filter(({ schema }) => !WEB_ONLY.has(schema));
const byName = new Map(examples.map((e) => [e.name, e]));

/** The same numbers on every computer. */
function dice(seed: number) {
  let a = seed;
  return (sides: number) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor(((t ^ (t >>> 14)) >>> 0) / 4294967296 * sides);
  };
}

const NUMBERS = ['0', '1', '2', '-1', '8', '22', '24', '25', '43', '50', '64', '79', '80', '81', '255', '256', '1975', '2015', '2016', '65535', '65536', '2147483647', '2147483648', '-2147483647', '-2147483648',
  '4294967296', '9007199254740993', '8.0', '8e0', '8E0', '80e-1', '-0', '0.0', '1.5', '1e-333', '22.0000000000000001', '8080', '8080.0', '1e3'];
const TEXTS = ['""', '" "', '"a"', '"N"', '"23"', '"024"', '"name"', '"Name"', '"n-m"', '"n\u00e9"', '"__proto__"', '"constructor"', '"\\ud800"', '"\\udc00x"', '"\\ud83d\\ude00"', '"\\u0000"', '"\\u00a0"', '"\\u0085"',
  '"saved"', '"waiting"', '"typing"', '"undone"', '"refused"', '"add"', '"edit"', '"undo"', '"restore"', '"desk"', '"cloud"', '"practice"', '"old_pc"', '"upsert"', '"delete"', '"too_large"', '"person"', '"driver"', '"Enter"',
  '"ab"', '"abc"', '"AB"', '"QUJD"', '"QQ=="', '"QR=="', '"QQ="', '"===="', '"A==="', '"wss://a.b/c"', '"wss://"', '"ws://a.b"', '"https://a.b/c"', '"HTTPS://a.b"', '"https://a b"', '"https://\u00e9.fr"', '"mailto:a@b.c"',
  '"2027-01-08T20:15:00Z"', '"2027-02-29T20:15:00Z"', '"2028-02-29T20:15:00.123456789Z"', '"2027-01-08T20:15:00.1234567890Z"', '"2027-01-08T24:00:00Z"', '"2027-01-08T20:15Z"', '"2027-01-08T20:15:60Z"', '"2027-01-08T20:15:00+00:00"', '"0000-01-01T00:00:00Z"',
  '"5b0f3c1e-7a44-4d0b-9a55-0d6c1f2a9e01"', '"5B0F3C1E-7a44-4d0b-9a55-0d6c1f2a9e01"', '"5b0f3c1e-7a44-9d0b-9a55-0d6c1f2a9e01"', '"00000000-0000-0000-0000-000000000000"',
  '~19:a', '~20:a', '~64:0', '~64:F', '~80:a', '~81:a', '~80:\u{1F600}', '~81:\u{1F600}', '~200:\u{1F600}', '~201:\u{1F600}', '~2000:a', '~2001:a'];
const OTHER = ['null', 'true', 'false', '[]', '{}', '[1]', '[[0,0,0]]', '[[0,0,1]]', '{"a":1}', '{"name":"x"}', '{"__proto__":"aa"}', '{"state":"pending"}'];
const NAMES = ['extra', '__proto__', 'constructor', 'name', 'reason', 'receipt', 'receiptTooLarge', 'queuePosition', 'draftId', 'hash', 'values', 'key', 'rowVersion', 'notSeenOnScreen', 'restricted', 'column', 'fixed', 'mask', 'lease', 'until', 'N\u00c3O', 'a b', ''];

const places = (v: Json, at = ''): string[] => {
  if (typeof v !== 'object' || v === null) return [at];
  return [at, ...Object.entries(v).flatMap(([key, x]) => (key.includes('.') ? [] : places(x, at ? `${at}.${key}` : key)))].filter(Boolean);
};
const get = (v: Json, path: string) => path.split('.').reduce<Json>((x, step) => (x as Record<string, Json>)[step]!, v);

/** The text of a message after these changes. A change that finds no place any more does nothing, here and in Rust. */
function textOf(value: Json, changes: Change[]): string {
  const all = structuredClone(value);
  changes.forEach(([path, text], n) => {
    const steps = path.split('.');
    const last = steps.pop()!;
    let box: Json | undefined = all;
    for (const step of steps) box = typeof box === 'object' && box !== null && Object.hasOwn(box, step) ? (box as Record<string, Json>)[step] : undefined;
    if (typeof box !== 'object' || box === null || (Array.isArray(box) && Number(last) >= box.length)) return;
    if (text === '') { if (Array.isArray(box)) box.splice(Number(last), 1); else Reflect.deleteProperty(box, last); return; }
    Object.defineProperty(box, last, { value: `@${n}@`, writable: true, enumerable: true, configurable: true });
  });
  return changes.reduce((out, [, text], n) => {
    const [, times, letter] = /^~(\d+):(.+)$/u.exec(text) ?? [];
    return out.replace(`"@${n}@"`, () => (times ? JSON.stringify(letter!.repeat(Number(times))) : text));
  }, JSON.stringify(all));
}

function answer(schema: SchemaName, text: string): boolean {
  let value: unknown;
  try { value = fromText(text); } catch { return false; }
  return SCHEMAS[schema].safeParse(value).success;
}

function make(): Case[] {
  const roll = dice(1994);
  const one = <T>(from: readonly T[]) => from[roll(from.length)]!;
  const change = (value: Json): Change => {
    const all = places(value);
    if (!all.length) return ['', ''];
    const path = one(all);
    const old = get(value, path);
    const same = typeof old === 'number' ? NUMBERS : typeof old === 'string' ? TEXTS : OTHER;
    switch (roll(10)) {
      case 0: return [path, ''];
      case 1: {
        const boxes = all.filter((p) => { const v = get(value, p); return typeof v === 'object' && v !== null && !Array.isArray(v); });
        const box = roll(boxes.length + 1);
        return [[...(boxes[box] === undefined ? [] : [boxes[box]]), one(NAMES)].join('.'), one([NUMBERS, TEXTS, OTHER][roll(3)]!)];
      }
      case 2: return [path, one([NUMBERS, TEXTS, OTHER][roll(3)]!)];
      default: return [path, one(same)];
    }
  };
  return Array.from({ length: HOW_MANY }, () => {
    // Every kind of message comes as often as any other, however many examples it has.
    const schema = one([...new Set(examples.map((e) => e.schema))]);
    const { name, value } = one(examples.filter((e) => e.schema === schema));
    if (typeof value !== 'object' || value === null) return [name, answer(schema, 'null') ? 1 : 0] satisfies Case;
    const changes = Array.from({ length: 1 + (roll(4) === 0 ? 1 : 0) }, () => change(value));
    return [name, answer(schema, textOf(value, changes)) ? 1 : 0, ...changes] satisfies Case;
  });
}

it('recorded/random.json holds what TypeScript says of 5,000 changed messages', () => {
  const all = make();
  const text = `[\n${all.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`;
  if (process.env.WRITE_RANDOM) writeFileSync(file, text);
  const kept = JSON.parse(readFileSync(file, 'utf8')) as Case[];
  expect(kept.length).toBe(HOW_MANY);
  const other = all.flatMap((c, n) => (JSON.stringify(c) === JSON.stringify(kept[n]) ? [] : [`${JSON.stringify(kept[n])} is now ${JSON.stringify(c)}`]));
  expect(other.slice(0, 20), `${other.length} are not the same`).toEqual([]);
  const good = all.filter(([, yes]) => yes).length;
  // A list that only says no proves nothing.
  expect(good).toBeGreaterThan(500);
  expect(HOW_MANY - good).toBeGreaterThan(500);
  for (const [name] of all) expect(byName.has(name)).toBe(true);
});
