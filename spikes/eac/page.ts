// Gives run.mjs one old computer at a time.
import engine from '../../apps/web/src/local/js-dos/pkg/wdosbox.js?url';
import engineWasm from '../../apps/web/src/local/js-dos/pkg/wdosbox.wasm.pack?url';
import type { Ask, Files } from './worker';

const raw = await (await fetch(engineWasm)).blob();
const wasm = await WebAssembly.compile(await new Response(raw.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const text = (b: Uint8Array) => { let out = ''; for (const x of b) out += String.fromCharCode(x); return btoa(out); };
let pc: Worker | undefined;
const ask = (message: Ask) => new Promise<unknown>((done, fail) => {
  pc!.onmessage = ({ data }: MessageEvent<{ ok?: unknown; bad?: string }>) => { if (data.bad) fail(new Error(data.bad)); else done(data.ok); };
  pc!.onerror = (e) => { fail(new Error(e.message)); };
  pc!.postMessage(message);
});
Object.assign(window, {
  start(files: [string, string][], conf: string) {
    pc?.terminate();
    pc = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    return ask({ op: 'start', engine: new URL(engine, document.baseURI).href, wasm, files: files.map(([n, b]) => [n, bytes(b)]), conf });
  },
  look: () => ask({ op: 'look' }),
  press: (letter: number, scan: number) => ask({ op: 'press', letter, scan }),
  files: async () => ((await ask({ op: 'files' })) as Files).map(([n, b]) => [n, text(b)]),
});
document.title = 'ready';
