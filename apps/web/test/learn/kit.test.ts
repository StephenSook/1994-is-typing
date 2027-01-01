import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { loadKit } from '../../src/learn/kit';

// That every worker really starts, and compiles its own programs, is seen in a real browser: tests/e2e/tests/learn.spec.ts.
afterEach(() => { vi.unstubAllGlobals(); });

const files: Record<string, string> = { 'wdosbox.wasm.pack': 'local/js-dos/pkg/', 'sccv.pack': 'local/sccv/', 'watch_bg.wasm.pack': 'learn/rules/' };
/** Our host, and the file it has lost: it sends a page of words for it, and says that all is well. */
function host(lost?: string) {
  const asked: unknown[] = [];
  vi.stubGlobal('fetch', (url: string, how: RequestInit) => {
    const name = url.split('/').pop()!.split('?')[0]!;
    asked.push(how.cache);
    return Promise.resolve(new Response(name === lost ? '<!doctype html>' : new Uint8Array(gunzipSync(readFileSync(`${import.meta.dirname}/../../src/${files[name]!}${name}`)))));
  });
  return asked;
}

it('a page of words in the place of a file is no kit', async () => {
  for (const name of Object.keys(files)) {
    host(name);
    await expect(loadKit(), name).rejects.toThrow();
  }
});

it('after a run that broke no kept file is taken again', async () => {
  const first = host();
  await loadKit();
  expect(first).toEqual(['default', 'default', 'default']);
  const again = host();
  expect((await loadKit(true)).book.length).toBeGreaterThan(0);
  expect(again).toEqual(['reload', 'reload', 'reload']);
});
