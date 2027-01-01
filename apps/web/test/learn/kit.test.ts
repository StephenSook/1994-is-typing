import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { loadKit, SLOW } from '../../src/learn/kit';

// That every worker really starts, and compiles its own programs, is seen in a real browser: tests/e2e/tests/learn.spec.ts.
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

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

/** A host that never answers, and one that sends the first part of each file and then nothing more. Both look like a page that hangs. */
it('a host that goes silent ends the wait', async () => {
  vi.useFakeTimers();
  for (const begins of [false, true]) {
    const stopped: unknown[] = [];
    vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => {
      const silent = new Promise<never>((__, no) => { signal?.addEventListener('abort', () => { stopped.push(signal.reason); no(signal.reason as Error); }); });
      silent.catch(() => {});
      if (!begins) return silent;
      return Promise.resolve(new Response(new ReadableStream({ start(c) { c.enqueue(new Uint8Array(4)); silent.catch((e: unknown) => { c.error(e); }); } })));
    });
    const said = expect(loadKit(), `begins: ${begins}`).rejects.toThrow('does not answer');
    await vi.advanceTimersByTimeAsync(SLOW + 1000);
    await said;
    expect(stopped.length, 'nothing goes on loading behind it').toBe(3);
  }
});

it('a slow host that goes on sending is waited for', async () => {
  vi.useFakeTimers();
  const all = new Uint8Array(50).fill(7);
  let ended = 0;
  vi.stubGlobal('fetch', () => {
    let at = 0;
    return Promise.resolve(new Response(new ReadableStream({
      async pull(c) {
        await new Promise((done) => { setTimeout(done, SLOW - 2000); });
        if (at >= all.length) { ended++; c.close(); } else c.enqueue(all.slice(at, at += 10));
      },
    })));
  });
  // These bytes are no program. So the end says that, and not that the host is silent, and it says it only when all have come.
  const said = expect(loadKit()).rejects.toThrow('is no program');
  await vi.advanceTimersByTimeAsync(8 * SLOW);
  await said;
  expect(ended).toBeGreaterThan(0);
});
