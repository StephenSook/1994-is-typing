// Our fast reader, with a spare one. When a file makes it break down, it is of no use any more: it still holds on to what it was doing. Then the spare
// one takes its place. Both come with the worker, so that nothing is fetched because of a file, which could be seen from outside.
import type { Files, Rules } from '../learn/rules';
import * as first from '../learn/rules/watch.js';
import * as spare from '../learn/rules/watch.js?spare';

export function steadyRules(wasm: WebAssembly.Module, all: (typeof first)[] = [first, spare]): Rules {
  let n = 0;
  let kept = new Uint8Array(0);
  // A person often chooses the same folder again. One table must not cost both readers.
  const broke: Uint8Array[] = [];
  all[0]!.initSync({ module: wasm });
  const work = <T>(job: (reader: typeof first) => T): T => {
    const now = all[n];
    // Both broke down. The checker still reads tables.
    if (!now) throw new Error('our fast reader is gone');
    try { return job(now); } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) { broke.push(kept); all[++n]?.initSync({ module: wasm }); }
      throw e;
    }
  };
  return {
    ask: (op, question) => JSON.parse(work((r) => r.ask(JSON.stringify({ op, ...question })))) as never,
    keep(folder, letters, files: Files) {
      const bytes = new Uint8Array(files.reduce((sum, [, b]) => sum + b.length, 0));
      files.reduce((at, [, b]) => { bytes.set(b, at); return at + b.length; }, 0);
      if (broke.some((b) => b.length === bytes.length && b.every((v, i) => v === bytes[i]))) throw new WebAssembly.RuntimeError('this one broke our reader before');
      kept = bytes;
      work((r) => { r.keep(folder, JSON.stringify([letters, files.map(([name, b]) => [name, b.length])]), bytes); });
    },
    forget(folder) { if (all[n]) work((r) => { r.forget(folder); }); },
  };
}
