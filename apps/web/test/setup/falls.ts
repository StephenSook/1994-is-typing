interface Reader { ask(question: string): string; keep(folder: string, files: string, bytes: Uint8Array): void; forget(folder: string): void }
/** The real reader, until it is asked for the columns of a table like `crash`. Then it breaks down, as WebAssembly does, and is of no use any more. */
export const falls = (fresh: (wasm: WebAssembly.Module) => Reader) => (wasm: WebAssembly.Module): Reader => {
  const reader = fresh(wasm);
  const bad = new Set<string>();
  let broken = false;
  const fall = () => { broken = true; throw new WebAssembly.RuntimeError('unreachable'); };
  return {
    ask(question) {
      const { op, folder, file } = JSON.parse(question) as { op: string; folder?: string; file?: string };
      return broken || (op === 'columns' && bad.has(`${folder} ${file}`)) ? fall() : reader.ask(question);
    },
    keep(folder, files, all) {
      if (broken) fall();
      let at = 0;
      for (const [name, size] of (JSON.parse(files) as [string, [string, number][]])[1]) {
        const text = String.fromCharCode(...all.subarray(at, at + Math.min(size, 200)));
        if (text.includes('18446744073709551615')) bad.add(`${folder} ${name}`); else bad.delete(`${folder} ${name}`);
        at += size;
      }
      reader.keep(folder, files, all);
    },
    forget(folder) { if (broken) fall(); reader.forget(folder); },
  };
};
