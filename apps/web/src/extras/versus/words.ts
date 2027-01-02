// The words of this part in the language that the page speaks now.
import { isolate, type Language } from '../../words';
import { en, type Key } from './words/en';

export type { Key } from './words/en';
export interface Words { lang: Language; draft: boolean; t(key: Key, values?: Record<string, string | number>): string }

const loaders = import.meta.glob<{ default: Record<Key, string> }>(['./words/*.ts', '!./words/en.ts']);

export function say(lang: Language, words: Record<Key, string>): Words {
  const number = new Intl.NumberFormat(lang).format;
  return {
    lang, draft: lang !== 'en',
    t: (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (slot, name: string) => {
      const value = values[name];
      return value === undefined ? slot : typeof value === 'number' ? number(value) : isolate(value);
    }),
  };
}
/** English when the others do not come. */
export async function loadVersusWords(lang: Language): Promise<Words> {
  const load = loaders[`./words/${lang}.ts`];
  return load ? load().then((m) => say(lang, m.default), () => say('en', en)) : say('en', en);
}
