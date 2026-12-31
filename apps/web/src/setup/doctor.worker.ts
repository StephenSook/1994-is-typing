// Reads the person's files on their own computer. The only thing it fetches is our own reader.
import { readScreen } from '../extras/fit/screen';
import type { Finding } from '../extras/fit/verdict';
import { loadRules, type Files, type Rules } from '../learn/rules';
import pack from '../learn/rules/watch_bg.wasm.pack?url';
import startChecker, { read_book } from '../local/checker/web.js';
import checker from '../local/checker/web_bg.wasm.pack?url';
import { examine, open, screen, tables, troubleWith } from './doctor';

export type DoctorAsk = { folder: { path: string; file: File }[] } | { screen: File };
export type DoctorAnswer = { found: Finding[] } | { problem: 'notText' | 'noScreen' | 'cannotRead' };

async function wasm(url: string): Promise<WebAssembly.Module> {
  const answer = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!answer.ok) throw new Error(`${answer.status} for our reader`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  return WebAssembly.compile(bytes);
}
const reader = async (): Promise<Rules> => loadRules(await wasm(pack));
const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function answer(ask: DoctorAsk): Promise<DoctorAnswer> {
  if ('screen' in ask) {
    const got = readScreen(await read(ask.screen));
    return 'problem' in got ? got : { found: screen(got.lines, await reader()) };
  }
  const files: Files = await Promise.all(ask.folder.map(async ({ path, file }): Promise<Files[number]> => [path, await read(file)]));
  const seen = open(files, await reader());
  // The checker says why. It is only fetched when there is something to ask.
  if (seen.refused.length) await startChecker({ module_or_path: await wasm(checker) });
  return { found: [...tables(seen, (one) => troubleWith(read_book, one)), ...examine(files)] };
}

self.onmessage = ({ data }: MessageEvent<DoctorAsk>) => {
  answer(data).then((a) => { self.postMessage(a); }, () => { self.postMessage({ problem: 'cannotRead' } satisfies DoctorAnswer); });
};
