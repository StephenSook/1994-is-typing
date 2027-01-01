// Is this a program that we tested ourselves? And what is not the same as in our copy of it?

/** `files`: the name of each file that a shop has, in capitals, and its hash. */
export interface Known { name: string; files: ReadonlyMap<string, string> }

/** `same`: the files that are ours, byte for byte. */
export interface Compared<F> { name: string; same: Set<F>; lacks: string[]; changed: F[] }

/** Is this one of our programs? Yes when the program file is ours, or when half of our names stand beside it. `near`: all files of its folder. */
export async function compare<F extends { name: string; bytes: Uint8Array }>(me: F, near: F[], known: readonly Known[]): Promise<Compared<F> | undefined> {
  const at = new Map(near.map((f) => [f.name.toUpperCase(), f]));
  for (const { name, files } of known) {
    if (!files.has(me.name.toUpperCase())) continue;
    const out: Compared<F> = { name, same: new Set(), lacks: [], changed: [] };
    for (const [file, hash] of files) {
      const here = at.get(file);
      if (!here) out.lacks.push(file);
      else if (await sha(here.bytes) === hash) out.same.add(here);
      else out.changed.push(here);
    }
    if (out.same.has(me) || out.lacks.length * 2 <= files.size) return out;
  }
}

const done = new WeakMap<Uint8Array, string>();
/** A folder with many programs asks for the same file many times. */
async function sha(b: Uint8Array): Promise<string> {
  let hash = done.get(b);
  if (!hash) {
    hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b as Uint8Array<ArrayBuffer>)), (n) => n.toString(16).padStart(2, '0')).join('');
    done.set(b, hash);
  }
  return hash;
}
