import { en, type Key, type Words } from './en';

export const languages = ['en', 'pt-BR', 'es', 'fr', 'de', 'it', 'nl', 'pl', 'cs', 'hu', 'tr', 'el', 'ru', 'uk', 'bg', 'sr', 'he', 'ar', 'fa', 'hi'] as const;
export type Language = typeof languages[number];
type Hashes = Record<Key, string>;

export interface Pack {
  lang: Language;
  words: Words;
  checked: null | { date: string; english: Hashes; local: Hashes };
  doubts: { key: Key; reason: string }[];
}

// A reviewer records these fingerprints at review time. Never generate a mark on load.
export function reviewHashes(words: Words): Hashes {
  const result = {} as Hashes;
  for (const key of Object.keys(en) as Key[]) {
    const text = JSON.stringify(words[key] ?? null);
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
    result[key] = (value >>> 0).toString(16).padStart(8, '0');
  }
  return result;
}

export function isDraft({ lang, words, checked }: Pack) {
  if (lang === 'en') return false;
  if (!checked?.date) return true;
  const source = reviewHashes(en);
  const local = reviewHashes(words);
  return (Object.keys(en) as Key[]).some(key =>
    checked.english[key] !== source[key] || checked.local[key] !== local[key]);
}

const loaders = {
  'pt-BR': () => import('./locales/pt-BR'),
  'es': () => import('./locales/es'),
  'fr': () => import('./locales/fr'),
  'de': () => import('./locales/de'),
  'it': () => import('./locales/it'),
  'nl': () => import('./locales/nl'),
  'pl': () => import('./locales/pl'),
  'cs': () => import('./locales/cs'),
  'hu': () => import('./locales/hu'),
  'tr': () => import('./locales/tr'),
  'el': () => import('./locales/el'),
  'ru': () => import('./locales/ru'),
  'uk': () => import('./locales/uk'),
  'bg': () => import('./locales/bg'),
  'sr': () => import('./locales/sr'),
  'he': () => import('./locales/he'),
  'ar': () => import('./locales/ar'),
  'fa': () => import('./locales/fa'),
  'hi': () => import('./locales/hi'),
};

export async function loadPack(lang: Language): Promise<Pack> {
  if (lang === 'en') return { lang, words: en, checked: null, doubts: [] };
  return (await loaders[lang]()).default;
}
