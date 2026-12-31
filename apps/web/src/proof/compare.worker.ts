// This worker lives for one pair. The only download is the checker itself.
import init from '../local/checker/web.js';
import pack from '../local/checker/web_bg.wasm.pack?url';
import { compareFiles } from './dbf';
import { wrongFile } from './limits';

async function load() {
  const response = await fetch(pack, { credentials: 'omit', redirect: 'error' });
  if (!response.ok) throw Error('Checker unavailable');
  const raw = new Uint8Array(await response.arrayBuffer());
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b
    ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    : raw;
  await init({ module_or_path: bytes });
}

self.onmessage = async ({ data: [before, after] }: MessageEvent<[File, File]>) => {
  try {
    await load();
  } catch {
    self.postMessage('Could not load the checker. Please try again.');
    return;
  }
  try {
    const a = new Uint8Array(await before.arrayBuffer());
    const b = new Uint8Array(await after.arrayBuffer());
    self.postMessage(compareFiles(a, b));
  } catch {
    self.postMessage(wrongFile);
  }
};
