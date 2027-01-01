// Fetches the emulator, the program with its practice book, and the rules. All from our own site.
import engine from '../local/js-dos/pkg/wdosbox.js?url';
import engineWasm from '../local/js-dos/pkg/wdosbox.wasm.pack?url';
import pack from '../local/sccv/sccv.pack?url';
import type { Kit } from './copies';
import type { Files } from './rules';
import rulesWasm from './rules/watch_bg.wasm.pack?url';

/** We pack the big files ourselves, because not every host packs WebAssembly. A host that unpacks them on the way is fine too. */
async function unpacked(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} for a file of the practice copy`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

/** The pack of src/local/sccv/build.py: one line that names the files, then their bytes. Read here once more, because the file that reads it
 *  for the practice copy brings the whole practice copy with it, and then the first page grows. */
function split(all: Uint8Array): Files {
  const end = all.indexOf(10);
  const { files } = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as { files: [string, number, string][] };
  let at = end + 1;
  const out = files.map(([name, length]): Files[number] => [name, all.slice(at, at += length)]);
  if (at !== all.length) throw new Error('the pack is cut short');
  return out;
}

/** The two programs stay as they are here, and each worker compiles its own. Compiled once for all, they shared the table in which Safari's
 *  engine keeps the machine code that it makes in the background, and WebKit sometimes ended the whole page over that table. */
export async function loadKit(): Promise<Kit> {
  const [wasm, rules, book] = await Promise.all([
    unpacked(engineWasm), unpacked(rulesWasm), unpacked(pack).then(split),
  ]);
  return { power: { engine: new URL(engine, document.baseURI).href, wasm }, rules, book };
}
