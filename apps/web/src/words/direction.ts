import type { Language } from './catalog';

export const input = { dir: 'auto' } as const;
export const oldWords = (lang: string) => ({ ...input, lang });
export const oldScreen = (lang: string) => ({ dir: 'ltr', lang } as const);

export function direction(lang: Language) {
  return lang === 'he' || lang === 'ar' || lang === 'fa' ? 'rtl' : 'ltr';
}

// Display only. A pasted direction control must not close the isolate early.
export function isolate(value: string) {
  // A paragraph break ends the isolate, so wrap each paragraph separately.
  return value.replace(/\p{Bidi_Control}/gu, '').split(/([\n\r\u0085\u2029])/u)
    .map((part, index) => index % 2 ? part : '\u2068' + part + '\u2069').join('');
}
