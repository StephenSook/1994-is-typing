// Fetches the engine, the program, the starting book and the checker from our own site, and starts the practice copy.
import checkerWasm from './checker/web_bg.wasm.pack?url';
import { loadChecker } from './checker';
import { computers } from './computer';
import engine from './js-dos/pkg/wdosbox.js?url';
import engineWasm from './js-dos/pkg/wdosbox.wasm.pack?url';
import { openKeep } from './keep';
import type { Files } from './pc.worker';
import { PracticeError, runPractice, type Options, type Practice } from './practice';
import pack from './sccv/sccv.pack?url';

async function get(url: string) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${answer.status} for a file of the practice copy`);
  return answer;
}
/** We pack the big files ourselves, because not every host packs WebAssembly. A host that unpacks them on the way is fine too. */
async function unpacked(url: string): Promise<Uint8Array<ArrayBuffer>> {
  const raw = new Uint8Array(await (await get(url)).arrayBuffer());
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

/** One tab at a time, because two would type into the same book. Gives back the way to let go. */
async function onlyHere(): Promise<() => void> {
  if (!('locks' in navigator)) return () => {}; // the book itself still refuses a second writer
  return new Promise((done, fail) => {
    navigator.locks.request('1994:practice', { ifAvailable: true }, (lock) => {
      if (!lock) return fail(new PracticeError('open_elsewhere'));
      return new Promise<void>((letGo) => { done(letGo); });
    }).catch(fail);
  });
}

export async function load(options: Options): Promise<Practice> {
  const letGo = await onlyHere();
  try {
    const [wasm, checker, files, keep] = await Promise.all([
      compile(engineWasm), compile(checkerWasm).then(loadChecker), unpacked(pack).then(split), openKeep(),
    ]);
    const practice = await runPractice({ keep, checker, computers: computers({ engine: new URL(engine, document.baseURI).href, wasm }), ...files }, options);
    return {
      ...practice,
      close() { practice.close(); letGo(); },
      async clear() { try { await practice.clear(); } finally { letGo(); } },
    };
  } catch (error) { letGo(); throw error; }
}
