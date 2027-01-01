// The words of the practice copy in the language that the page speaks now.
import type { Language } from '../words';
import { en, type Key } from './words/en';

const loaders = import.meta.glob<{ default: Record<Key, string> }>(['./words/*.ts', '!./words/en.ts']);
const here = new Map<Language, Record<Key, string>>([['en', en]]);
const asked = new Set<Language>();

/** English until the others are there, and when they do not come. `heard` runs when they came. */
export function wordsOf(lang: Language, heard: () => void): Record<Key, string> {
  const load = loaders[`./words/${lang}.ts`];
  if (load && !asked.has(lang)) {
    asked.add(lang);
    load().then((m) => { here.set(lang, m.default); heard(); }, () => { asked.delete(lang); });
  }
  return here.get(lang) ?? en;
}
