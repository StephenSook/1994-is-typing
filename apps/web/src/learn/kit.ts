// Fetches the emulator, the program with its practice book, and the rules. All from our own site.
import engine from '../local/js-dos/pkg/wdosbox.js?url';
import engineWasm from '../local/js-dos/pkg/wdosbox.wasm.pack?url';
import { split } from '../local/load';
import pack from '../local/sccv/sccv.pack?url';
import type { Kit } from './copies';
import rulesWasm from './rules/watch_bg.wasm.pack?url';

/** We pack the big files ourselves, because not every host packs WebAssembly. A host that unpacks them on the way is fine too. */
async function unpacked(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} for a file of the practice copy`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

export async function loadKit(): Promise<Kit> {
  const [wasm, rules, files] = await Promise.all([
    unpacked(engineWasm).then((b) => WebAssembly.compile(b)), unpacked(rulesWasm).then((b) => WebAssembly.compile(b)), unpacked(pack).then(split),
  ]);
  return { power: { engine: new URL(engine, document.baseURI).href, wasm }, rules, book: [...files.program, ...files.book] };
}
