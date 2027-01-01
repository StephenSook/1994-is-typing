import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { Copies } from '../../src/learn/copies';
import { judge } from '../../src/learn/judge';
import { loadKit } from '../../src/learn/kit';

const got: unknown[] = [];
class Fake { postMessage(m: unknown) { got.push(m); } terminate() { /* nothing runs */ } }
/** Every compiled program in a message, however deep it lies. */
const modules = (x: unknown): number => x instanceof WebAssembly.Module ? 1 : ArrayBuffer.isView(x) || !x || typeof x !== 'object' ? 0 : Object.values(x).reduce((n: number, v) => n + modules(v), 0);

afterEach(() => { vi.unstubAllGlobals(); });

// Safari's engine makes machine code in the background, and keeps it in a table of the compiled program. When several workers share one
// compiled program they share that table, and WebKit 2413 sometimes ended the whole page over it.
it('no worker shares a compiled program with another one', async () => {
  const web = `${import.meta.dirname}/../../src/`;
  const files: Record<string, string> = { 'wdosbox.wasm.pack': 'local/js-dos/pkg/', 'sccv.pack': 'local/sccv/', 'watch_bg.wasm.pack': 'learn/rules/' };
  vi.stubGlobal('Worker', Fake);
  vi.stubGlobal('fetch', (url: string) => { const name = url.split('/').pop()!.split('?')[0]!; return Promise.resolve(new Response(new Uint8Array(gunzipSync(readFileSync(web + files[name]! + name))))); });
  const kit = await loadKit();
  const copies = new Copies<string>(3, kit, 'cp860', { begin() {}, seen() {}, done() {}, lost() {} });
  const rules = judge(kit.rules, 'cp860', kit.book);
  const plugs = got.filter((m) => (m as { t: string }).t === 'plug');
  expect(plugs).toHaveLength(4);
  expect(modules({ a: [new WebAssembly.Module(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]))] })).toBe(1);
  expect(plugs.map(modules)).toEqual([0, 0, 0, 0]);
  copies.end();
  rules.end();
});
