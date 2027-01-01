// Is this a program that we tested ourselves? Its bytes tell, never its name. And what is not the same as in our copy of it?

/** `files`: the name of each file that a shop has, in capitals, and its hash. */
export interface Known { name: string; files: ReadonlyMap<string, string> }
export interface Compared { name: string; lacks: string[]; changed: string[] }

/** `near`: all files of the program's folder. */
export async function compare(me: { bytes: Uint8Array }, near: { name: string; path: string; bytes: Uint8Array }[], known: readonly Known[]): Promise<Compared | undefined> {
  const mine = await sha(me.bytes);
  const ours = known.find(({ files }) => [...files.values()].includes(mine));
  if (!ours) return;
  const at = new Map(near.map((f) => [f.name.toUpperCase(), f]));
  const out: Compared = { name: ours.name, lacks: [], changed: [] };
  for (const [file, hash] of ours.files) {
    // A shop may have given the program file another name.
    if (hash === mine) continue;
    const here = at.get(file);
    if (!here) out.lacks.push(file);
    else if (await sha(here.bytes) !== hash) out.changed.push(here.path);
  }
  return out;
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
