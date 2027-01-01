import { en } from '../../../apps/web/src/words/en.ts';
import { en as learner } from '../../../apps/web/src/learn/words/en.ts';

// Treat shared vocabulary as local only in the language where it occurs.
// Include values, never translation keys or names of interpolation slots.
function tokens(value: unknown): string[] {
  if (typeof value === 'string') return value.replace(/\{\w+\}/g, '').toLowerCase().match(/\p{L}+/gu) ?? [];
  return value && typeof value === 'object' ? Object.values(value).flatMap(tokens) : [];
}
const english = new Set([...tokens([en, learner]), 'up', 'down', 'left', 'right', 'escape', 'enter', 'tab']);
const lists = new Map<string, string[]>();
export async function vocabulary(lang: string) {
  if (lang === 'en') return [];
  if (!lists.has(lang)) {
    const shop = (await import('../../../apps/web/src/words/locales/' + lang + '.ts')).default.words;
    const learn = (await import('../../../apps/web/src/learn/words/' + lang + '.ts')).default;
    const local = new Set(tokens([shop, learn]));
    lists.set(lang, [...english].filter(word => !local.has(word)));
  }
  return lists.get(lang)!;
}
