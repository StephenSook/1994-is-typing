// Is this a program that we tested ourselves? Its bytes tell, never its name. And what is not the same as in our copy of it?

/** `files`: the name of each file that a shop has, in capitals, and its hash. `start`: the one that starts the program. */
export interface Known { name: string; start: string; files: ReadonlyMap<string, string> }
/** `lacks`: files of ours that nobody saw here. `here`: those that are here, and if each is the same. Of one that could not be opened, nobody knows. */
export interface Compared { name: string; lacks: string[]; here: (Near & { same: boolean })[] }

export interface Near { path: string; bytes: Uint8Array }
/** Only the file that starts a program tells which one it is. A data file can be empty, and every empty file has the same hash. */
export async function which(bytes: Uint8Array, known: readonly Known[]): Promise<Known | undefined> {
  const mine = await sha(bytes);
  return known.find(({ start, files }) => files.get(start) === mine);
}

/** `near`: all files of its folder, by their names as in DOS. */
export async function compare(ours: Known, near: ReadonlyMap<string, readonly Near[]>): Promise<Compared> {
  const out: Compared = { name: ours.name, lacks: [], here: [] };
  for (const [file, hash] of ours.files) {
    // Each file with this name, for two can stand there as A.DAT and a.dat. A shop may have given the program file another name.
    const here = near.get(file) ?? [];
    if (!here.length && file !== ours.start) out.lacks.push(file);
    for (const f of here) out.here.push({ path: f.path, bytes: f.bytes, same: await sha(f.bytes) === hash });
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
