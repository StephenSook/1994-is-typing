// Puts /setup into the build, with our samples. vite.config.ts wraps its settings in `withSetup`.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import type { Plugin, UserConfig } from 'vite';

/** One program of ours that a visitor can try. `url`: one pack with all its files. `bytes`: how much comes over the line. */
export interface Sample { id: string; name: string; maker: string; source: string; url: string; bytes: number }

const repo = resolve(import.meta.dirname, '../../../..');
/** The practice copy serves this one already, as the same pack. */
const SERVED: Record<string, string> = { sccv: 'apps/web/src/local/sccv/sccv.pack' };
/** One that opens whole, one with a damaged table, and one that our reader knows no table of. */
const SAMPLES = ['sccv', 'fluxo', 'dhpos'];

interface Manifest { name: string; maker: string; source: string; mayShare: boolean; mayHost: boolean }
export const manifest = (id: string) => JSON.parse(readFileSync(resolve(repo, 'programs', id, 'manifest.json'), 'utf8')) as Manifest;
/** A program that we may not give away stops the build. */
export function readSample(id: string, { name, maker, source, mayShare, mayHost } = manifest(id)): Omit<Sample, 'url' | 'bytes'> {
  if (!mayShare || !mayHost) throw new Error(`programs/${id}/manifest.json does not let us serve it`);
  // A maker's own page is a better place than a file to download.
  return { id, name, maker, source: source.endsWith('.zip') ? new URL(source).origin : source };
}
/** The form of src/local/sccv/sccv.pack: one line that names the files, then their bytes. */
export function packSample(id: string): Uint8Array {
  const served = SERVED[id];
  if (served) return readFileSync(resolve(repo, served));
  const files = ['files', 'book'].flatMap((part) => {
    const from = resolve(repo, 'programs', id, part);
    return existsSync(from) ? readdirSync(from).sort().map((name) => [name, readFileSync(resolve(from, name))] as const) : [];
  });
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

export const withSetup = <T extends UserConfig>(config: T): T => {
  const rolldownOptions = config.build?.rolldownOptions;
  const input = { ...(rolldownOptions?.input as Record<string, string>), setup: 'setup/index.html' };
  return { ...config, plugins: [...(config.plugins ?? []), samples()], build: { ...config.build, rolldownOptions: { ...rolldownOptions, input } } };
};
