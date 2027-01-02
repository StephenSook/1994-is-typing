// Fetches the engine, the program, the starting book and the checker from our own site, and starts the practice copy.
import checkerWasm from './checker/web_bg.wasm.pack?url';
import { loadChecker } from './checker';
import { computers } from './computer';
import engine from './js-dos/pkg/wdosbox.js?url';
import engineWasm from './js-dos/pkg/wdosbox.wasm.pack?url';
import { onlyHere, openKeep } from './keep';
import type { Files } from './pc.worker';
import { PracticeError, runPractice, type Options, type Practice } from './practice';
import pack from './sccv/sccv.pack?url';

/** A host that sends nothing for so long is gone. A slow one that goes on sending is not. */
const SILENT = 30000;
export async function get(url: string, silent = SILENT): Promise<Uint8Array<ArrayBuffer>> {
  const stop = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const heard = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(new Error('nothing came for a file of the practice copy')), silent); };
  heard();
  try {
    const answer = await fetch(url, { signal: stop.signal });
    if (!answer.ok || !answer.body) throw new Error(`${answer.status} for a file of the practice copy`);
    const counted = answer.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({ transform(piece, on) { heard(); on.enqueue(piece); } }));
    return new Uint8Array(await new Response(counted).arrayBuffer());
  } finally { clearTimeout(timer!); }
}
/** We pack the big files ourselves, because not every host packs WebAssembly. A host that unpacks them on the way is fine too. */
async function unpacked(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const raw = await get(url);
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const compile = async (url: string) => WebAssembly.compile(await unpacked(url));

/** One line of JSON and then the files, one after another. */
export function split(all: Uint8Array): { program: Files; book: Files } {
  const end = all.indexOf(10);
  const { files } = JSON.parse(new TextDecoder().decode(all.subarray(0, end))) as { files: [string, number, 'program' | 'book'][] };
  const out = { program: [] as Files, book: [] as Files };
  let at = end + 1;
  for (const [name, length, kind] of files) out[kind].push([name, all.slice(at, at += length)]);
  if (at !== all.length) throw new Error('the pack is cut short');
  return out;
}

export async function load(options: Options): Promise<Practice> {
  let practice: Practice | undefined;
  let taken = false;
  const { letGo, still } = await onlyHere(options.take, () => { taken = true; practice?.taken(); });
  try {
    const [wasm, checker, files, keep] = await Promise.all([
      // The worker compiles the engine itself. WebKit sometimes ended the whole page over a program that was compiled here and then given to workers.
      unpacked(engineWasm), compile(checkerWasm).then(loadChecker), unpacked(pack).then(split), openKeep(),
    ]);
    // This tab can have slept since it got the lock. The number that it reads now would then be the one of the tab that took the book.
    const own: typeof keep = { ...keep, async shop(...args) { const shop = await keep.shop(...args); await still(); return shop; } };
    practice = await runPractice({ keep: own, checker, computers: computers({ engine: new URL(engine, document.baseURI).href, wasm }), ...files }, { ...options, onGone(why) { letGo(); options.onGone?.(why); } });
    const opened = practice;
    // It was taken over while the files came.
    if (taken) { opened.close(); throw new PracticeError('open_elsewhere'); }
    return {
      ...opened,
      close() { opened.close(); letGo(); },
      async clear() { try { await opened.clear(); } finally { letGo(); } },
    };
  } catch (error) { letGo(); throw error; }
}
