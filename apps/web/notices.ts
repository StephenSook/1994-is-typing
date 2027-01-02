// Writes notices.txt into the built page: the licence of everything in it that other people made. It looks into the files that were built, so nothing has to be
// kept up to date by hand, and a package without a licence stops the build.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import { WHOSE } from './src/local/whose.ts';
import { manifest, SAMPLES } from './src/setup/build.ts';

const WEB = import.meta.dirname;
const REPO = resolve(WEB, '../..');
const TEXT = /^(licen[cs]e|notice|copying|copyright)/i;
/** Our own folders with the work of somebody else. Each has the licence beside it, and one that is not named here stops the build. */
const FOLDERS: Record<string, { name: string; source: string }> = {
  'src/local/sccv/LICENSE.txt': WHOSE.sccv,
  'src/local/js-dos/LICENSE.txt': WHOSE['js-dos'],
  'src/look/fonts/spleen/LICENSE': { name: 'Spleen, a font', source: 'https://github.com/fcambus/spleen' },
  'public/fonts/SPLEEN-LICENSE.txt': { name: 'Spleen, a font', source: 'https://github.com/fcambus/spleen' },
  'public/fonts/INSTRUMENT-SANS-LICENSE.txt': { name: 'Instrument Sans, a font', source: 'https://github.com/Instrument/instrument-sans' },
  'public/fonts/JERSEY-20-LICENSE.txt': { name: 'Jersey 20, a font', source: 'https://github.com/scfried/soft-type-jersey' },
};

interface Work { name: string; text: string }
const inside = (folder: string) => readdirSync(folder, { recursive: true, encoding: 'utf8' }).map((f) => join(folder, f)).filter((f) => statSync(f).isFile());

/** The folders of the installed packages that these files come from. */
export const packagesOf = (files: Iterable<string>) => new Set([...files].flatMap((f) => /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+(?=\/)/.exec(f.split('?')[0]!) ?? []));

/** An installed package with all the words that it asks us to hand on. */
export function packageWork(folder: string): Work {
  const { name, version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { name: string; version: string };
  const texts = readdirSync(folder).filter((f) => TEXT.test(f)).sort();
  if (!texts.some((f) => /^(licen[cs]e|copying)/i.test(f))) throw Error(`${name} ${version} is in the built page and has no licence beside it. Look for it, and do not ship the page without.`);
  return { name: `${name} ${version}`, text: texts.map((f) => readFileSync(join(folder, f), 'utf8').trim()).join('\n\n') };
}

/** Other people's work in our own folders. */
export function folderWorks(web = WEB, known = FOLDERS): Work[] {
  const found = ['src', 'public'].flatMap((f) => inside(join(web, f))).filter((f) => /(^|-)licen[cs]e(\.txt|\.md)?$/i.test(basename(f)));
  const names = found.map((f) => f.slice(web.length + 1)).sort();
  if (names.join() !== Object.keys(known).sort().join()) throw Error(`notices.ts knows other licences than the ones that are here: ${names.join(', ')}`);
  return names.map((f) => ({ name: `${known[f]!.name} (${known[f]!.source})`, text: readFileSync(join(web, f), 'utf8') }));
}

/** The programs that a visitor can try at /setup. */
const programs = (): Work[] => SAMPLES.map((id) => { const { name, maker, source } = manifest(id); return { name: `${name}, by ${maker} (${source})`, text: readFileSync(join(REPO, 'programs', id, 'LICENSE'), 'utf8') }; });

/** What Cargo.lock names for the two parts that are made from Rust. */
export function crates(lock = readFileSync(join(REPO, 'Cargo.lock'), 'utf8')): string[] {
  const all = lock.split('[[package]]').slice(1).map((part) => ({
    name: /^name = "(.*)"$/m.exec(part)![1]!, version: /^version = "(.*)"$/m.exec(part)![1]!, outside: /^source = /m.test(part),
    needs: [...(/^dependencies = \[([^\]]*)\]/m.exec(part)?.[1] ?? '').matchAll(/"(.*?)"/g)].map((m) => m[1]!),
  }));
  const seen = new Set<(typeof all)[number]>();
  const go = (need: string) => {
    const [name, version] = need.split(' ');
    const one = all.find((p) => p.name === name && (!version || p.version === version));
    if (!one) throw Error(`Cargo.lock has no ${need}`);
    if (!seen.has(one)) { seen.add(one); one.needs.forEach(go); }
  };
  ['web', 'watch'].forEach(go);
  return [...seen].filter((p) => p.outside).map((p) => `${p.name} ${p.version}`).sort();
}
const RUST = 'The Rust standard library';
/** Written by licences/rust.py, because the computer that builds the page has no Cargo. */
export function rustWorks(text = readFileSync(join(WEB, 'licences/rust.txt'), 'utf8'), wanted = crates()): Work[] {
  const works = text.split(/^==== /m).slice(1).map((part) => ({ name: part.slice(0, part.indexOf('\n')), text: part.slice(part.indexOf('\n') + 1) }));
  const names = works.filter((w) => w.name !== RUST && w.text.trim()).map((w) => w.name).sort();
  if (names.join() !== wanted.join()) throw Error('licences/rust.txt is not about the packages in Cargo.lock. Run: cargo fetch && python3 apps/web/licences/rust.py');
  return works;
}

/** One text for all that have the same one. */
export function noticesText(works: Work[]): string {
  const by = new Map<string, Set<string>>();
  for (const { name, text } of works) { const words = text.replace(/[ \t\r]+$/gm, '').trim(); by.set(words, (by.get(words) ?? new Set()).add(name)); }
  const parts = [...by].map(([text, names]) => ({ names: [...names].sort((a, b) => a.localeCompare(b, 'en')), text })).sort((a, b) => a.names[0]!.localeCompare(b.names[0]!, 'en'));
  return ['1994 Is Typing', 'This page also brings the work of other people. These are their names and their licences.', ...parts.map(({ names, text }) => `${'='.repeat(72)}\n${names.join('\n')}\n${'-'.repeat(72)}\n\n${text}`)].join('\n\n') + '\n';
}

/** Every source that the maps of the built files name, the ones of the workers too. `copied` = what was copied as it is, by its name in the page, and where it was. */
export function builtFrom(dir: string, copied: ReadonlyMap<string, readonly string[]> = new Map()): string[] {
  const files = inside(dir);
  const scripts = files.filter((f) => /assets\/.*\.js$/.test(f));
  const mapped = scripts.filter((f) => existsSync(`${f}.map`));
  const blind = scripts.filter((f) => !mapped.includes(f) && !copied.get(f.slice(dir.length + 1))?.length);
  if (!scripts.length || blind.length) throw Error(`notices.ts reads the maps of the built scripts, and there is none for: ${blind.join(', ') || 'any of them'}`);
  const maps = mapped.flatMap((f) => (JSON.parse(readFileSync(`${f}.map`, 'utf8')) as { sources: string[] }).sources.map((s) => resolve(dirname(f), s.replaceAll('\0', ''))));
  return [...maps, ...[...copied.values()].flat().map((f) => resolve(WEB, f))];
}

export const withNotices = (): Plugin => ({
  name: 'notices', apply: 'build', enforce: 'post',
  writeBundle({ dir }, bundle) {
    const copied = new Map(Object.values(bundle).flatMap((f) => (f.type === 'asset' ? [[f.fileName, f.originalFileNames] as const] : [])));
    const packages = [...packagesOf(builtFrom(dir!, copied))].map(packageWork);
    writeFileSync(join(dir!, 'notices.txt'), noticesText([...packages, ...folderWorks(), ...programs(), ...rustWorks()]));
  },
});
