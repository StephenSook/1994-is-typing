// Three ways to change the program's customer file behind its back. Each works on the real bytes, as anybody with the file could do it.
// Nothing here knows what the checker looks at.
import type { Files } from './pc.worker';
import { map } from './sccv';

/** Where it was changed. One byte has a before and an after. Bytes that were taken out have only their number. */
export interface Change { file: string; at: number; count: number; from?: number; to?: number }
export type FileAttack = 'byte' | 'gone' | 'old';

const NAME = 'NOMCLI';
const DELETED = 0x2a;

/** Where the records begin, how long one is, how many there are, and where the name stands in each. As the file itself says it. */
function shapeOf(dbf: Uint8Array) {
  const view = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength);
  const [count, start, size] = [view.getUint32(4, true), view.getUint16(8, true), view.getUint16(10, true)];
  // The first byte of a record says whether it was deleted. The columns come after it, in the order of the header.
  for (let at = 32, name = 1; at < start && dbf[at] !== 13; at += 32) {
    if (String.fromCharCode(...dbf.subarray(at, at + 11)).startsWith(`${NAME}\0`)) return { count, start, size, name };
    name += dbf[at + 16]!;
  }
  throw new Error('This is not the customer file');
}

/** The next letter, so what stands there afterwards still looks like a name. */
const other = (letter: number) => (letter >= 65 && letter < 90 ? letter + 1 : 65);

/** A new book with the one change in it. The one that it was given stays as it is. */
export function attack(kind: FileAttack, files: Files): { files: Files; change: Change } {
  const old = files.find(([name]) => name === map.file)![1];
  const { count, start, size, name } = shapeOf(old);
  const last = start + (count - 1) * size;
  let now: Uint8Array;
  let change: Change;
  if (kind === 'gone') {
    // The last record goes out, and the header counts one less, as if it had not been written.
    now = new Uint8Array(old.length - size);
    now.set(old.subarray(0, last));
    now.set(old.subarray(last + size), last);
    new DataView(now.buffer).setUint32(4, count - 1, true);
    change = { file: map.file, at: last, count: size };
  } else {
    let record = last;
    if (kind === 'old') for (record = start; old[record] === DELETED; record += size);
    const at = record + name;
    now = old.slice();
    now[at] = other(old[at]!);
    change = { file: map.file, at, count: 1, from: old[at]!, to: now[at] };
  }
  return { files: files.map(([n, bytes]) => [n, n === map.file ? now : bytes]), change };
}
