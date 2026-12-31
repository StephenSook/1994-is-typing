// The words of this page in the reader's language. The language is chosen in the same way as on the first page.
import { browserLanguage, direction, isolate, type Language } from '../words';
import { en, type Key } from './words/en';

export type { Key } from './words/en';
export interface Words { lang: Language; dir: 'ltr' | 'rtl'; draft: boolean; t(key: Key, values?: Record<string, string | number>): string; bytes(n: number): string }

const loaders = import.meta.glob<{ default: Record<Key, string> }>(['./words/*.ts', '!./words/en.ts']);

export function say(lang: Language, words: Record<Key, string>): Words {
  const number = new Intl.NumberFormat(lang).format;
  const bytes = new Intl.NumberFormat(lang, { style: 'unit', unit: 'byte', unitDisplay: 'long' }).format;
  return {
    lang, dir: direction(lang), draft: lang !== 'en', bytes,
    t: (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (slot, name: string) => {
      const value = values[name];
      return value === undefined ? slot : typeof value === 'number' ? number(value) : isolate(value);
    }),
  };
}
export async function loadLearnWords(lang = browserLanguage()): Promise<Words> {
  const load = loaders[`./words/${lang}.ts`];
  return load ? say(lang, (await load()).default) : say('en', en);
}
