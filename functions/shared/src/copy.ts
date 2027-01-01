import { createHash } from 'node:crypto';
/**
 * One copy of a book in the store. The first line is JSON, `[["CVBCLIEN.DBF",4334],...]`: names in capitals, in the order of
 * their letters, each with its number of bytes. The bytes follow in the same order. `crates/runner` writes the same form.
 *
 * The name of the object is `shops/<shop>/<sha>`. The hash is over the names and the bytes, not over this form, so
 * nobody has to trust the first line: the checker counts the hash again.
 */
export type Directory = [name: string, length: number][];
export interface Copy { directory: Directory; bytes: Uint8Array }

export class DamagedCopy extends Error {}

/** No real book here comes near these. A machine that sends more is broken. */
const MOST_FILES = 512;
export const MOST_BYTES = 32 * 1024 * 1024;

export const objectOf = (shopId: string, sha: string) => `shops/${shopId}/${sha}`;

export function unpack(object: Uint8Array): Copy {
  const end = object.subarray(0, 64 * 1024).indexOf(10);
  if (end < 0) throw new DamagedCopy('no first line');
  let directory: unknown;
  try {
    directory = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(object.subarray(0, end)));
  } catch {
    throw new DamagedCopy('the first line is not JSON');
  }
  if (!Array.isArray(directory) || directory.length === 0 || directory.length > MOST_FILES) throw new DamagedCopy('no list of files');
  let before = '';
  let total = 0;
  for (const entry of directory as unknown[]) {
    if (!Array.isArray(entry) || entry.length !== 2) throw new DamagedCopy('a file has a name and a length');
    const [name, length] = entry as unknown[];
    if (typeof name !== 'string' || !/^[A-Z0-9_$~!#%&@^{}()'-]{1,8}(\.[A-Z0-9_$~!#%&@^{}()'-]{1,3})?$/.test(name)) throw new DamagedCopy('not a file name of DOS');
    if (name <= before) throw new DamagedCopy('the names are not in order');
    if (!Number.isSafeInteger(length) || (length as number) < 0) throw new DamagedCopy('not a length');
    before = name;
    total += length as number;
  }
  const bytes = object.subarray(end + 1);
  if (total !== bytes.length || total > MOST_BYTES) throw new DamagedCopy('the lengths do not fit the bytes');
  return { directory: directory as Directory, bytes };
}

export function pack(files: Record<string, Uint8Array>): Uint8Array {
  const names = Object.keys(files).sort();
  const line = new TextEncoder().encode(JSON.stringify(names.map((n) => [n, files[n]!.length])) + '\n');
  const object = new Uint8Array(names.reduce((sum, n) => sum + files[n]!.length, line.length));
  object.set(line);
  let at = line.length;
  for (const n of names) {
    object.set(files[n]!, at);
    at += files[n]!.length;
  }
  return object;
}

/** The name of a book: over every file in the order of its name, the name and the bytes, each with its length in front (8 bytes, little end first). */
export function bookSha(files: Record<string, Uint8Array>): string {
  const sum = createHash('sha256');
  for (const name of Object.keys(files).sort()) {
    for (const part of [Buffer.from(name), files[name]!]) {
      const length = Buffer.alloc(8);
      length.writeBigUInt64LE(BigInt(part.length));
      sum.update(length).update(part);
    }
  }
  return sum.digest('hex');
}
