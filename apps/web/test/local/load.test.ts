import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { load } from '../../src/local/load';
import type { Ask } from '../../src/local/pc.worker';

afterEach(() => { vi.unstubAllGlobals(); });

// WebKit sometimes ended the whole page over a program that was compiled in the page and then given to workers (lane/learn2, kit.test.ts).
it('the page gives the worker the bytes of the engine, and no compiled program', async () => {
  const asks: Ask[] = [];
  // No other tab has the book.
  vi.stubGlobal('navigator', { locks: { query: async () => ({}), request: async (_: string, __: object, run: () => Promise<void>) => run() } });
  vi.stubGlobal('Worker', class { postMessage(m: Ask) { asks.push(m); } terminate() { /* nothing runs */ } });
  const folders: Record<string, string> = { 'wdosbox.wasm.pack': 'js-dos/pkg/', 'sccv.pack': 'sccv/', 'web_bg.wasm.pack': 'checker/' };
  vi.stubGlobal('fetch', async (url: string) => { const name = url.split('/').pop()!.split('?')[0]!; return new Response(new Uint8Array(gunzipSync(readFileSync(`${import.meta.dirname}/../../src/local/${folders[name]!}${name}`)))); });
  // It waits for the first picture, and this worker never draws one.
  void load({ onEvent() { /* not looked at */ } } as unknown as Parameters<typeof load>[0]);
  await vi.waitFor(() => expect(asks).not.toHaveLength(0), 4000);
  const [first] = asks;
  if (first?.op !== 'start') throw Error('the computer was not started first');
  expect(first.start.wasm).not.toBeInstanceOf(WebAssembly.Module);
  expect([...first.start.wasm.subarray(0, 4)]).toEqual([0, 97, 115, 109]);
});
