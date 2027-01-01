import { en, type Key, type Words } from './en';

export const languages = ['en', 'pt-BR', 'es', 'fr', 'de', 'it', 'nl', 'pl', 'cs', 'hu', 'tr', 'el', 'ru', 'uk', 'bg', 'sr', 'he', 'ar', 'fa', 'hi'] as const;
export type Language = typeof languages[number];
export type Hashes = Record<Key, string>;

export interface Pack {
  lang: Language;
  words: Words;
  checked: null | { date: string; english: Hashes; local: Hashes };
  doubts: { key: Key; reason: string }[];
  /** Comes with the translation. */
  isReviewed?: (pack: Pack) => boolean;
}

/** Without the measure, a translation counts as not read. */
export const isDraft = (pack: Pack) => pack.lang !== 'en' && !pack.isReviewed?.(pack);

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
  // The words are needed, the measure is not: without it they count as not read, and the page says so.
  const [pack, review] = await Promise.all([loaders[lang](), import('./review').catch(() => undefined)]);
  return { ...pack.default, isReviewed: review?.isReviewed };
}
