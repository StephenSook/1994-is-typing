// Reads the person's files on their own computer. The only thing it fetches is our own reader, and that at once, before any file is there.
import { readScreen } from '../extras/fit/screen';
import type { Finding } from '../extras/fit/verdict';
import { loadRules, type Files, type Rules } from '../learn/rules';
import pack from '../learn/rules/watch_bg.wasm.pack?url';
import startChecker, { decode, read_book } from '../local/checker/web.js';
import checker from '../local/checker/web_bg.wasm.pack?url';
import { examine, type Examined } from './doctor';
import { screen } from './screens';

export type DoctorAsk = { folder: { path: string; file: File }[] } | { screen: File };
export type DoctorAnswer = { examined: Examined } | { found: Finding[] } | { problem: 'notText' | 'noScreen' | 'cannotRead' | 'noReader' };
export type DoctorSays = DoctorAnswer & { id: number };
type Told = { id: number; ask: DoctorAsk } | { stop: number };

async function wasm(url: string): Promise<WebAssembly.Module> {
  const answer = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!answer.ok) throw new Error(`${answer.status} for our reader`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  return WebAssembly.compile(bytes);
}
async function readers(): Promise<Rules> {
  const [rules, book] = await Promise.all([wasm(pack), wasm(checker)]);
  await startChecker({ module_or_path: book });
  return loadRules(rules);
}
const ready = readers().catch(() => undefined);

const stopped = new Set<number>();
/** Lets a stop come in between two files. */
const pauseOf = (id: number) => async () => {
  await new Promise<void>((go) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); go(); }; port2.postMessage(0); });
  if (stopped.has(id)) throw new Error('stopped');
};
const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function answer(ask: DoctorAsk, rules: Rules, pause: () => Promise<void>): Promise<DoctorAnswer> {
  if ('screen' in ask) {
    const got = readScreen(await read(ask.screen));
    return 'problem' in got ? got : { found: screen(got, rules) };
  }
  const files: Files = [];
  for (let at = 0; at < ask.folder.length; at += 50) {
    files.push(...await Promise.all(ask.folder.slice(at, at + 50).map(async ({ path, file }): Promise<Files[number]> => [path, await read(file)])));
    await pause();
  }
  return { examined: await examine(files, rules, { read_book, decode }, pause) };
}

async function tell(id: number, ask: DoctorAsk): Promise<DoctorAnswer> {
  const rules = await ready;
  if (!rules) return { problem: 'noReader' };
  return answer(ask, rules, pauseOf(id)).catch((): DoctorAnswer => ({ problem: 'cannotRead' }));
}

self.onmessage = ({ data }: MessageEvent<Told>) => {
  if ('stop' in data) { stopped.add(data.stop); return; }
  void tell(data.id, data.ask).then((a) => { if (!stopped.delete(data.id)) self.postMessage({ ...a, id: data.id } satisfies DoctorSays); });
};
