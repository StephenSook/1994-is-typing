// Our own programs for a visitor who has none. Nothing is fetched before the press. Then the files go the same way as a folder of the person.
import samples from 'virtual:samples';
import type { Sample } from './build';
import type { Gone, Taken } from './folder';

export type { Sample } from './build';
export const SAMPLES: readonly Sample[] = samples;
/** Its name inside a sentence, which brings its own full stop. */
export const nameOf = ({ name }: Sample) => name.replace(/\.$/, '');
/** From here on a person wants to know how much comes over their line. */
export const LARGE = 300_000;

/** One line that names the files, then their bytes. */
function unpack(all: Uint8Array<ArrayBuffer>, id: string, folder: string): Taken {
  const end = all.indexOf(10);
  const { program, files } = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as { program: string; files: [name: string, length: number][] };
  if (program !== id) throw new Error(`this is the pack of ${program}`);
  let at = end + 1;
  const out = files.map(([name, length]) => ({ path: `${folder}/${name}`, file: new File([all.slice(at, at += length)], name) }));
  if (!out.length || at !== all.length) throw new Error('the pack is cut short');
  return out;
}

/** `ms`: less than the page waits for a folder, so that the person reads the true reason. */
export const fetchSample = ({ id, url, name }: Sample, ms = 45_000) => async (gone: Gone): Promise<Taken> => {
  try {
    const answer = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(ms) });
    if (!answer.ok) return 'noSample';
    const raw = new Uint8Array(await answer.arrayBuffer());
    if (gone()) return 'noSample';
    // A host may have unpacked it on the way.
    return unpack(raw[0] === 0x1f && raw[1] === 0x8b ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : raw, id, name);
  } catch { return 'noSample'; }
};
