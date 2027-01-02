// The day of the old computer. The checker is the real one, and the old program's work is a save that we captured from it.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { LiveEvent, Vals } from '@1994/contract';
import { expect, it, vi } from 'vitest';
import { initial, receive } from '../../src/phone/store';
import { loadChecker, type Checker, type MachineDays } from '../../src/local/checker';
import type { Computers } from '../../src/local/computer';
import { openKeep } from '../../src/local/keep';
import { split } from '../../src/local/load';
import type { Files } from '../../src/local/pc.worker';
import { runPractice } from '../../src/local/practice';

const root = resolve(import.meta.dirname, '../../../..');
const unpack = (name: string) => new Uint8Array(gunzipSync(readFileSync(resolve(root, 'apps/web/src/local', name))));
const { program, book } = split(unpack('sccv/sccv.pack'));
const saved = JSON.parse(readFileSync(resolve(root, 'crates/check/tests/saves/sccv.json'), 'utf8')) as
  { run: { values: Vals }; changes: Record<string, [at: number, hex: string][]> };
const DAY = { start: '20261231', end: '20261231' };

/** The files after the captured save. */
const after = (files: Files): Files => files.map(([name, old]) => {
  const parts = (saved.changes[name] ?? []).map(([at, hex]) => ({ at, bytes: Uint8Array.from(hex.match(/../g)!, (b) => parseInt(b, 16)) }));
  const now = new Uint8Array(Math.max(old.length, ...parts.map((p) => p.at + p.bytes.length)));
  now.set(old);
  for (const p of parts) now.set(p.bytes, p.at);
  return [name, now];
});

const computers = (days: MachineDays): Computers => ({
  make: () => {
    let files: Files = [];
    return {
      start: async (all) => { files = all; },
      type: async () => { files = after(files); },
      open: async (plan) => ({ code: plan.code, boxes: plan.boxes.map((b) => b.want) }),
      files: async () => files, last: async () => files, days: async () => days, rest: async () => undefined, end: () => undefined,
    };
  },
  cut: async () => undefined,
  hold: () => undefined,
  end: () => undefined,
});

const real = async () => loadChecker(await WebAssembly.compile(unpack('checker/web_bg.wasm.pack')));
let n = 0;
/** One entry on a computer with these days: how it ended, and what the page asked the checker. */
async function entry(days: MachineDays) {
  const checker = await real();
  const asked: Parameters<Checker['check']>[] = [];
  const watched: Checker = { ...checker, check: (...q) => { asked.push(q); return checker.check(...q); } };
  const keep = await openKeep(`days ${n++}`);
  let page = initial('');
  const practice = await runPractice({ keep, checker: watched, computers: computers(days), program, book }, {
    onEvent(event: LiveEvent) { if (!page.shopId) page = initial(event.shopId); page = receive(page, event, 0); },
  });
  // The program counts the number of the customer itself, so nobody types it.
  const { code: _, ...values } = saved.run.values;
  const { id } = await practice.save(values);
  await vi.waitFor(() => { expect(['saved', 'refused', 'set_aside']).toContain(page.jobs.get(id!)?.state); }, { timeout: 4000 });
  return { state: page.jobs.get(id!)?.state, asked, checker };
}

it('a normal entry is saved, and the checker is asked with the day of the old computer', async () => {
  const { state, asked, checker } = await entry(DAY);
  expect(state).toBe('saved');
  const [input, parent, files] = asked[0]!;
  expect(input.machineDays).toEqual(DAY);
  const verdict = checker.check(input, parent, files);
  expect(verdict.records.added).toMatchObject([{ formId: 'customer', key: '23', other: ['CODCLI', 'DATCLI'] }]);
  expect(checker.records(files)).toHaveLength(23);
  // The same question without the days, and with the day after.
  const { machineDays: _, ...without } = input;
  expect(() => checker.check(without as typeof input, parent, files)).toThrow(/^day: .*cannot say/);
  expect(() => checker.check({ ...input, machineDays: { start: '20270101', end: '20270101' } }, parent, files)).toThrow(/^day: /);
});

it('an entry over midnight is saved with the day before and with the day after', async () => {
  expect((await entry({ start: '20261231', end: '20270101' })).state).toBe('saved');
  expect((await entry({ start: '20261230', end: '20261231' })).state).toBe('saved');
});

it('an entry with a day that the old computer did not have is not saved', async () => {
  expect((await entry({ start: '20261229', end: '20261230' })).state).toBe('set_aside');
});
