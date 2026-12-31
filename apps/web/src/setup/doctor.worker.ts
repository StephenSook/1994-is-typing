// Reads the person's files on their own computer. The only thing it fetches is our own reader.
import { readScreen } from '../extras/fit/screen';
import type { Finding } from '../extras/fit/verdict';
import { loadRules, type Files, type Rules } from '../learn/rules';
import pack from '../learn/rules/watch_bg.wasm.pack?url';
import { examine, screen, tables } from './doctor';

export type DoctorAsk = { folder: { path: string; file: File }[] } | { screen: File };
export type DoctorAnswer = { found: Finding[] } | { problem: 'notText' | 'noScreen' | 'cannotRead' };

async function reader(): Promise<Rules> {
  const answer = await fetch(pack, { credentials: 'omit', redirect: 'error' });
  if (!answer.ok) throw new Error(`${answer.status} for our reader`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  return loadRules(await WebAssembly.compile(bytes));
}
const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function answer(ask: DoctorAsk): Promise<DoctorAnswer> {
  if ('screen' in ask) {
    const got = readScreen(await read(ask.screen));
    return 'problem' in got ? got : { found: screen(got.lines, await reader()) };
  }
  const files: Files = await Promise.all(ask.folder.map(async ({ path, file }): Promise<Files[number]> => [path, await read(file)]));
  return { found: [tables(files, await reader()), ...examine(files)] };
}

self.onmessage = ({ data }: MessageEvent<DoctorAsk>) => {
  answer(data).then((a) => { self.postMessage(a); }, () => { self.postMessage({ problem: 'cannotRead' } satisfies DoctorAnswer); });
};
