// Our fast reader. A file that makes it break down leaves it of no use: it still holds on to what it was doing. Then a fresh one takes its place,
// out of the same module, so nothing is fetched because of a file, which could be seen from outside.
import fresh from 'virtual:fresh-reader';
import type { Files, Rules } from '../learn/rules';

export function steadyRules(wasm: WebAssembly.Module): Rules {
  let reader = fresh(wasm);
  const work = <T>(job: () => T): T => {
    try { return job(); } catch (e) {
      if (e instanceof WebAssembly.RuntimeError) reader = fresh(wasm);
      throw e;
    }
  };
  return {
    ask: (op, question) => JSON.parse(work(() => reader.ask(JSON.stringify({ op, ...question })))) as never,
    keep(folder, letters, files: Files) {
      const bytes = new Uint8Array(files.reduce((sum, [, b]) => sum + b.length, 0));
      files.reduce((at, [, b]) => { bytes.set(b, at); return at + b.length; }, 0);
      work(() => { reader.keep(folder, JSON.stringify([letters, files.map(([name, b]) => [name, b.length])]), bytes); });
    },
    forget(folder) { work(() => { reader.forget(folder); }); },
  };
}
