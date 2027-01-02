// The words of this part in the language that the page speaks now.
import { useEffect, useState } from 'react';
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

/** English until the others are there, and when they do not come. */
export function useTrickWords(lang: Language): Words {
  const [words, setWords] = useState(() => say('en', en));
  useEffect(() => {
    let left = false;
    const load = loaders[`./words/${lang}.ts`];
    if (load) load().then((m) => { if (!left) setWords(say(lang, m.default)); }, () => undefined);
    else setWords(say('en', en)); // eslint-disable-line react-hooks/set-state-in-effect -- back to English, which is here already
    return () => { left = true; };
  }, [lang]);
  return words;
}
