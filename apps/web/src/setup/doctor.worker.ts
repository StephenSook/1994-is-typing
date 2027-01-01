// Reads the person's files on their own computer. The only thing it fetches is our own reader.
import { readScreen } from '../extras/fit/screen';
import type { Finding } from '../extras/fit/verdict';
import { loadRules, type Files, type Rules } from '../learn/rules';
import pack from '../learn/rules/watch_bg.wasm.pack?url';
import startChecker, { read_book } from '../local/checker/web.js';
import checker from '../local/checker/web_bg.wasm.pack?url';
import { examine, open, screen, tables, troubleWith } from './doctor';

export type DoctorAsk = { folder: { path: string; file: File }[] } | { screen: File };
export type DoctorAnswer = { found: Finding[] } | { problem: 'notText' | 'noScreen' | 'cannotRead' | 'noReader' };

async function wasm(url: string): Promise<WebAssembly.Module> {
  const answer = await fetch(url, { credentials: 'omit', redirect: 'error' });
  if (!answer.ok) throw new Error(`${answer.status} for our reader`);
  const raw = new Uint8Array(await answer.arrayBuffer());
  const bytes = raw[0] === 0x1f && raw[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : raw;
  return WebAssembly.compile(bytes);
}
/** Both parts of our reader, every time and before a file is opened. So what is fetched tells nobody what the files hold. */
async function readers(): Promise<Rules> {
  const [rules, book] = await Promise.all([wasm(pack), wasm(checker)]);
  await startChecker({ module_or_path: book });
  return loadRules(rules);
}
const read = async (file: File) => new Uint8Array(await file.arrayBuffer());

async function answer(ask: DoctorAsk, rules: Rules): Promise<DoctorAnswer> {
  if ('screen' in ask) {
    const got = readScreen(await read(ask.screen));
    return 'problem' in got ? got : { found: screen(got, rules) };
  }
  const files: Files = await Promise.all(ask.folder.map(async ({ path, file }): Promise<Files[number]> => [path, await read(file)]));
  return { found: [...tables(open(files, rules), (one) => troubleWith(read_book, one)), ...examine(files)] };
}

async function tell(ask: DoctorAsk): Promise<DoctorAnswer> {
  const rules = await readers().catch(() => undefined);
  if (!rules) return { problem: 'noReader' };
  return answer(ask, rules).catch((): DoctorAnswer => ({ problem: 'cannotRead' }));
}

self.onmessage = ({ data }: MessageEvent<DoctorAsk>) => { void tell(data).then((a) => { self.postMessage(a); }); };
