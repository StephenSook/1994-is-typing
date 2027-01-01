// Reads the person's files on their own computer. The only thing it fetches is our own reader, and that at once, before any file is there.
import { readScreen } from '../extras/fit/screen';
import type { Finding } from '../extras/fit/verdict';
import type { Rules } from '../learn/rules';
import pack from '../learn/rules/watch_bg.wasm.pack?url';
import startChecker, { decode, read_book } from '../local/checker/web.js';
import checker from '../local/checker/web_bg.wasm.pack?url';
import { examine, type Examined } from './doctor';
import { readAll, type Picked } from './folder';
import { KNOWN } from './known-lists';
import { steadyRules } from './readers';
import { screen } from './screens';
import { UNOPENED } from './shapes';

export type DoctorAsk = { folder: Picked[] } | { screen: File };
export type DoctorAnswer = { examined: Examined } | { found: Finding[] } | { problem: 'notText' | 'noScreen' | 'cannotRead' | 'noReader' };
export type DoctorSays = DoctorAnswer & { id: number };
type Told = { id: number; ask: DoctorAsk };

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
  return steadyRules(rules);
}
const ready = readers().catch(() => undefined);

const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function answer(ask: DoctorAsk, rules: Rules): Promise<DoctorAnswer> {
  if ('screen' in ask) {
    const got = readScreen(await read(ask.screen));
    return 'problem' in got ? got : { found: screen(got, rules) };
  }
  const files = await readAll(ask.folder);
  // Not one of them could be opened. Then there is nothing to say about this folder.
  if (files.every(([, bytes]) => bytes === UNOPENED)) return { problem: 'cannotRead' };
  return { examined: await examine(files, rules, { read_book, decode }, KNOWN) };
}

async function tell(ask: DoctorAsk): Promise<DoctorAnswer> {
  const rules = await ready;
  if (!rules) return { problem: 'noReader' };
  return answer(ask, rules).catch((): DoctorAnswer => ({ problem: 'cannotRead' }));
}

self.onmessage = ({ data }: MessageEvent<Told>) => {
  void tell(data.ask).then((a) => { self.postMessage({ ...a, id: data.id } satisfies DoctorSays); });
};
