// Puts /setup into the build, with our samples. vite.config.ts wraps its settings in `withSetup`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { Plugin, UserConfig } from 'vite';

/** One program of ours that a visitor can try. `licence`: its short name, if it has one. `download`: the maker's own file. `url`: one pack with all its
    files. `bytes`: how much comes over the line. */
export interface Sample { id: string; name: string; maker: string; licence?: string; source: string; download?: string; url: string; bytes: number }

const repo = resolve(import.meta.dirname, '../../../..');
/** The practice copy serves this one already, as the same pack. */
const SERVED: Record<string, string> = { sccv: 'apps/web/src/local/sccv/sccv.pack' };
/** One that opens whole, one with a damaged table, and one that our reader knows no table of. */
const SAMPLES = ['sccv', 'fluxo', 'dhpos'];

interface Manifest { name: string; maker: string; licence: string; source: string; mayShare: boolean; mayHost: boolean }
export const manifest = (id: string) => JSON.parse(readFileSync(resolve(repo, 'programs', id, 'manifest.json'), 'utf8')) as Manifest;
/** A program that we may not give away stops the build. */
export function readSample(id: string, { name, maker, licence, source, mayShare, mayHost } = manifest(id)): Omit<Sample, 'url' | 'bytes'> {
  if (!mayShare || !mayHost) throw new Error(`programs/${id}/manifest.json does not let us serve it`);
  const file = source.endsWith('.zip');
  // Its maker asked for a link to his page, and for one to his own download beside our copy.
  return { id, name, maker, ...(/^[\w.+-]+$/.test(licence) && { licence }), source: file ? new URL(source).origin : source, ...(file && { download: source }) };
}

type Named = [name: string, bytes: Uint8Array];
/** Every file that the list of this program names, and no other one, each with the right hash. Else the build stops. */
function check(id: string, from: string, files: Named[]): Named[] {
  const sha = new Map(readFileSync(resolve(from, id, 'FILES.sha256'), 'utf8').split('\n').flatMap((line) => { const [, hash, name] = /^(\w{64}) {2}(?:files|book)\/(.+)$/.exec(line) ?? []; return hash && name ? [[name, hash] as const] : []; }));
  const wrong = files.filter(([name, bytes]) => sha.get(name) !== createHash('sha256').update(bytes).digest('hex')).map(([name]) => name);
  const missing = [...sha.keys()].filter((name) => !files.some(([here]) => here === name));
  if (!sha.size || wrong.length || missing.length || files.length !== sha.size) throw new Error(`programs/${id}/FILES.sha256: wrong ${wrong.join(', ')}; missing ${missing.join(', ')}`);
  return files;
}
/** What is in a pack: one line that names the files, then their bytes. */
function unpack(pack: Uint8Array): Named[] {
  const all = gunzipSync(pack);
  let at = all.indexOf(10) + 1;
  const { files } = JSON.parse(all.subarray(0, at).toString()) as { files: [name: string, length: number][] };
  return files.map(([name, length]) => [name, all.subarray(at, at += length)]);
}
/** The form of src/local/sccv/sccv.pack. `from`: where the programs stand. */
export function packSample(id: string, from = resolve(repo, 'programs')): Uint8Array {
  const served = SERVED[id];
  if (served) { const pack = readFileSync(resolve(repo, served)); check(id, from, unpack(pack)); return pack; }
  const files = check(id, from, ['files', 'book'].flatMap((part) => {
    const folder = resolve(from, id, part);
    return readdirSync(folder).sort().map((name): Named => [name, readFileSync(resolve(folder, name))]);
  }));
  const head = JSON.stringify({ program: id, files: files.map(([name, bytes]) => [name, bytes.length]) });
  return gzipSync(Buffer.concat([Buffer.from(`${head}\n`), ...files.map(([, bytes]) => bytes)]), { level: 9 });
}

const NAME = 'virtual:samples';
function samples(): Plugin {
  let built = false;
  const packs = new Map<string, Uint8Array>();
  return {
    name: 'setup-samples',
    configResolved(config) { built = config.command === 'build'; },
    resolveId: (id) => (id === NAME ? `\0${NAME}` : undefined),
    load(id) {
      if (id !== `\0${NAME}`) return;
      const lines = SAMPLES.map((sample) => {
        const pack = packSample(sample);
        const about = { ...readSample(sample), bytes: pack.length };
        if (SERVED[sample]) return `{ ...${JSON.stringify(about)}, url: ${sample} }`;
        const url = `/assets/${sample}-${createHash('sha256').update(pack).digest('hex').slice(0, 8)}.pack`;
        if (built) this.emitFile({ type: 'asset', fileName: url.slice(1), source: pack }); else packs.set(url, pack);
        return JSON.stringify({ ...about, url });
      });
      const served = Object.entries(SERVED).map(([sample, path]) => `import ${sample} from ${JSON.stringify(`${resolve(repo, path)}?url`)};`);
      return `${served.join('\n')}\nexport default [${lines.join(', ')}];`;
    },
    configureServer(server) {
      server.middlewares.use((ask, answer, next) => { const pack = packs.get(ask.url ?? ''); if (pack) answer.end(pack); else next(); });
    },
  };
}

const READER = 'virtual:fresh-reader';
/** wasm-bindgen writes a module that can hold one reader for ever. The same lines inside a function give a new one each time. */
export function freshReader(): Plugin {
  return {
    name: 'setup-fresh-reader',
    resolveId: (id) => (id === READER ? `\0${READER}` : undefined),
    load(id) {
      if (id !== `\0${READER}`) return;
      const file = resolve(import.meta.dirname, '../learn/rules/watch.js');
      this.addWatchFile(file);
      // Behind this line stands only the way that fetches the reader, and we bring it along.
      const [lines, rest] = readFileSync(file, 'utf8').split('\nlet __wbg_init_promise;');
      const parts = ['ask', 'keep', 'forget'];
      if (!rest || !lines!.includes('\nfunction initSync(') || parts.some((name) => !lines!.includes(`\nexport function ${name}(`))) throw new Error('watch.js has another form now');
      return `export default function fresh(module) {\n${lines!.replace(/^export function/gm, 'function')}\ninitSync({ module });\nreturn { ${parts.join(', ')} };\n}`;
    },
  };
}

export const withSetup = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), setup: 'setup/index.html' };
  const inWorkers = config.worker?.plugins;
  return { ...config, plugins: [...(config.plugins ?? []), samples(), freshReader()], worker: { ...config.worker, plugins: () => [...(inWorkers?.() ?? []), freshReader()] }, build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
