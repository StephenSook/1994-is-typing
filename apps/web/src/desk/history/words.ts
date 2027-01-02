// The words of the history and of the power cut, in the reader's language. They load with their screens. Everything but English is a draft.
import type { Language } from '../../words';
import { isolate } from '../../words';
import { en, type Key } from './words/en';

export type { Key } from './words/en';
export type Table = Record<Key, string>;
export type Say = (key: Key, values?: Record<string, string | number>) => string;

const loaders = import.meta.glob<{ default: Table }>(['./words/*.ts', '!./words/en.ts']);

export const say = (words: Table, number: (n: number) => string): Say => (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (slot, name: string) => {
  const value = values[name];
  return value === undefined ? slot : typeof value === 'number' ? number(value) : isolate(value);
});

const loaded = new Map<Language, Promise<Table>>();
/** The same promise for the same language, so that a screen can wait for it. Without the words of a language the English ones are used. */
export function tableFor(lang: Language): Promise<Table> {
  let table = loaded.get(lang);
  if (!table) loaded.set(lang, table = loaders[`./words/${lang}.ts`]?.().then((m) => m.default, () => en) ?? Promise.resolve(en));
  return table;
}
