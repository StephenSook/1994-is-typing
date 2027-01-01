// The words of this page in the reader's language. The language is chosen in the same way as on the first page.
import { browserLanguage, direction, isolate, type Language } from '../words';
import { en, type Key } from './words/en';

export type { Key } from './words/en';
export interface Words {
  lang: Language; dir: 'ltr' | 'rtl'; draft: boolean;
  t(key: Key, values?: Record<string, string | number>): string;
  size(bytes: number): string; list(all: string[]): string; day(date: Date): string; language(code: string): string; country(code: string): string;
}

const loaders = import.meta.glob<{ default: Record<Key, string> }>(['./words/*.ts', '!./words/en.ts']);

export function say(lang: Language, words: Record<Key, string>): Words {
  const number = new Intl.NumberFormat(lang).format;
  const unit = (name: string) => new Intl.NumberFormat(lang, { style: 'unit', unit: name, maximumFractionDigits: 1 }).format;
  const [mega, kilo] = [unit('megabyte'), unit('kilobyte')];
  const list = new Intl.ListFormat(lang, { type: 'conjunction' });
  const [languages, countries] = [new Intl.DisplayNames(lang, { type: 'language' }), new Intl.DisplayNames(lang, { type: 'region' })];
  return {
    lang, dir: direction(lang), draft: lang !== 'en',
    t: (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (slot, name: string) => {
      const value = values[name];
      return value === undefined ? slot : typeof value === 'number' ? number(value) : isolate(value);
      // Between words from right to left, a number and its KB would change places.
    }).replace(/[\p{Nd}.,\u066b\u066c]+ KB/gu, (size) => (direction(lang) === 'rtl' ? isolate(size) : size)),
    size: (n) => (n >= 1e6 ? mega(n / 1e6) : kilo(Math.ceil(n / 1e3))),
    list: (all) => list.format(all),
    day: new Intl.DateTimeFormat(lang, { dateStyle: 'long' }).format,
    language: (code) => languages.of(code) ?? code,
    country: (code) => countries.of(code) ?? code,
  };
}
export async function loadSetupWords(lang = browserLanguage()): Promise<Words> {
  const load = loaders[`./words/${lang}.ts`];
  return load ? say(lang, (await load()).default) : say('en', en);
}
