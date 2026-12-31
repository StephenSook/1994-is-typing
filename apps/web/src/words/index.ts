import { languages, loadPack, type Language, type Pack } from './catalog';
import { format } from './format';
import { phoneWords } from './phone';

export { languages, loadPack, reviewHashes, type Language, type Pack } from './catalog';
export { nameOf } from './phone';
export { input, oldScreen, oldWords, isolate, direction } from './direction';
export type { Key, Words } from './en';
export { shopClock, usShop, stateZones, type Shop } from './zones';

/** The name of this place. It is the same in every language. */
/** What the cat says. It is the same in every language, and nobody has to hear it read out. */
export const purr = 'prrr';
export const brand = '1994 Is Typing';

const preference = 'phone.language';

export function browserLanguage(preferences = globalThis.navigator?.languages ?? []) {
  try {
    const choice = localStorage.getItem(preference);
    const known = languages.find(lang => lang === choice);
    if (known) return known;
  } catch { /* Private browsing can disable storage. */ }
  for (const tag of preferences) {
    const base = tag.toLowerCase().split('-')[0];
    const match = languages.find(lang => lang.split('-')[0] === base);
    if (match) return match;
  }
  return 'en';
}

export function wordsFor(pack: Pack) {
  const words = format(pack);
  return { ...words, ...phoneWords(words.t), doubts: pack.doubts };
}

export async function loadWords(lang = browserLanguage()) {
  return wordsFor(await loadPack(lang));
}

// Pass null to go back to the browser's choice.
export async function chooseLanguage(lang: Language | null) {
  const selected = lang && await loadWords(lang);
  try {
    if (lang) localStorage.setItem(preference, lang);
    else localStorage.removeItem(preference);
  } catch { /* The choice still works for this page. */ }
  return selected ?? loadWords();
}
