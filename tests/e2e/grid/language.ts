const file = '../../../apps/web/src/words/en.ts';
const source = import(file);
import { en as learner } from '../../../apps/web/src/learn/words/en.ts';

// Treat shared vocabulary as local only in the language where it occurs.
// Include values, never translation keys or names of interpolation slots.
function tokens(value: unknown): string[] {
  if (typeof value === 'string') return value.replace(/\{\w+\}/g, '').toLowerCase().match(/\p{L}+/gu) ?? [];
  return value && typeof value === 'object' ? Object.values(value).flatMap(tokens) : [];
}
const english = source.then(({ en }) => new Set([...tokens([en, learner]), 'up', 'down', 'left', 'right', 'escape', 'enter', 'tab']));
const lists = new Map<string, string[]>();
export async function vocabulary(lang: string) {
  if (lang === 'en') return [];
  if (!lists.has(lang)) {
    const shop = (await import('../../../apps/web/src/words/locales/' + lang + '.ts')).default.words;
    const learn = (await import('../../../apps/web/src/learn/words/' + lang + '.ts')).default;
    const local = new Set(tokens([shop, learn]));
    lists.set(lang, [...await english].filter(word => !local.has(word)));
  }
  return lists.get(lang)!;
}

// Compare the actual title to the word file, independently of the rendered state.
export async function labels(lang: string) {
  const pack = lang === 'en' ? undefined : (await import('../../../apps/web/src/words/locales/' + lang + '.ts')).default;
  const { en } = await source;
  const words = pack?.words ?? en;
  const title = (state: 'saved' | 'refused' | 'unsure') => {
    const local = words[state] as string | undefined;
    return local && pack && !pack.checked?.date ? local + ' (\u2068' + en[state] + '\u2069)' : local ?? en[state];
  };
  return {
    saved: title('saved'), refused: title('refused'), unsure: title('unsure'),
    unsureChoices: [words.buttonMissing ?? en.buttonMissing, words.buttonThere ?? en.buttonThere],
    conflictChoices: [words.buttonTheirs ?? en.buttonTheirs, words.buttonChange ?? en.buttonChange],
    take: words.buttonTake ?? en.buttonTake,
    arrows: ['keyUp','keyDown','keyLeft','keyRight'].map(key => words[key] ?? en[key as keyof typeof en]) as string[],
  };
}
