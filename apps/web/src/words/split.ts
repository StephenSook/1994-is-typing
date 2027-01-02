// Takes the English words apart for the build: the ones that the first scripts name stay there, and the others come with the parts that show them.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { JobKind, JobState } from '@1994/contract';
import type { Plugin } from 'vite';
import type { Checked } from '../phone/rules';
import { en, type Key } from './en.ts';

const WORDS = import.meta.dirname;
const SRC = dirname(WORDS);
const MAIN = join(SRC, 'main.tsx');
export const REST = join(WORDS, 'rest.ts');
const LIST = join(WORDS, 'en.ts');

/** These come out of data, so no script has to name them. */
const FROM_DATA: Record<JobState | JobKind | Checked['problems'][number]['code'], true> = {
  waiting: true, typing: true, checking: true, saved: true, refused: true, conflict: true, unsure: true, set_aside: true, undone: true, dropped: true,
  add: true, edit: true, desk: true, undo: true, restore: true, import: true,
  required: true, mask: true, choice: true, date: true, century: true, number: true, minus: true, places: true, unsupported: true, letter: true, length: true,
};

const file = (from: string, name: string) => {
  const path = resolve(dirname(from), name);
  return [path, `${path}.ts`, `${path}.tsx`, join(path, 'index.ts')].find((p) => /\.tsx?$/.test(p) && existsSync(p));
};
const text = (path: string) => readFileSync(path, 'utf8');
/** Everything that loads together with this script. */
export function together(root: string): Set<string> {
  const all = new Set([root]);
  for (const path of all) {
    for (const [, from, alone] of text(path).matchAll(/^(?:(?:import|export)\s(?!type\b)[^;'"]*?\sfrom\s*'(\.[^']+)'|import\s*'(\.[^']+)')/gm)) {
      const next = file(path, (from ?? alone)!);
      if (next) all.add(next);
    }
  }
  return all;
}
/** The scripts that these ones load later. */
export const later = (paths: Iterable<string>) => new Set([...paths].flatMap((path) => [...text(path).matchAll(/\bimport\('(\.[^']+)'\)/g)].flatMap(([, name]) => file(path, name!) ?? [])));

const named = (path: string) => [...text(path).matchAll(/['"`](\w+)['"`]/g)].map(([, word]) => word!).filter((word): word is Key => Object.hasOwn(en, word));
/** The words that the first scripts can show. One too many costs a few bytes. One too few cannot be: they have no other way to name it. */
export function firstWords(): Set<Key> {
  return new Set([...Object.keys(FROM_DATA) as Key[], ...[...together(MAIN)].filter((path) => path !== LIST).flatMap(named)]);
}

const part = (keep: (key: Key) => boolean) => JSON.stringify(Object.fromEntries(Object.entries(en).filter(([key]) => keep(key as Key))));

export const splitWords = (): Plugin => ({
  name: 'split-words',
  apply: 'build',
  load(id) {
    const path = id.split('?')[0];
    if (path !== LIST && path !== REST) return undefined;
    const first = firstWords();
    const code = path === LIST ? `export const en = ${part((key) => first.has(key))};` : `import { en } from './en';\nObject.assign(en, ${part((key) => !first.has(key))});`;
    return { code, moduleType: 'js', map: { mappings: '' } };
  },
});
