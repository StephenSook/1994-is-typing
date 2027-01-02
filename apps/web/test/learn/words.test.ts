// @vitest-environment node
import { expect, it } from 'vitest';
import { say } from '../../src/learn/words';
import { en, type Key } from '../../src/learn/words/en';
import { languages } from '../../src/words';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every language of the site has every line, with the same places for words', async () => {
  expect(languages.length).toBe(20);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../src/learn/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words).sort(), lang).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key].trim(), `${lang} ${key}`).not.toBe('');
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    expect(say(lang, words).draft).toBe(true);
  }
  expect(say('en', en).draft).toBe(false);
});

/** The words of before, and the same claim in each language. A person who reads this page must not take a draft for a finished map. */
const LEARNED = { en: 'learn', ar: 'علم', bg: 'изуч|още учи|науч', cs: 'učí|učen|aučeno', de: 'lernt', el: 'μαθαίν|μαθε', es: 'aprend', fa: 'یاد', fr: 'appren|appris', he: 'לומד|נלמד', hi: 'सीख', hu: 'tanul', it: 'impar', nl: 'leert|leren|eleerd', pl: 'uczy|pozna', 'pt-BR': 'aprend', ru: 'изуч|учит', sr: 'науч|учењ|учав', tr: 'öğren', uk: 'вивч|вчит' };

it('no language says that a program was learned, and each says that a person has to check the map', async () => {
  expect(Object.keys(LEARNED).sort()).toEqual([...languages].sort());
  for (const [lang, said] of Object.entries(LEARNED)) {
    const words = lang === 'en' ? en : (await import(`../../src/learn/words/${lang}.ts`) as { default: Record<Key, string> }).default;
    for (const [key, line] of Object.entries(words)) expect(line, `${lang} ${key}`).not.toMatch(new RegExp(said, 'i'));
    // A draft, nobody has checked it, a person has to.
    expect(words.learned.split(/(?<=[.।])\s+/).length, lang).toBe(3);
    expect(words.lead.split(/(?<=[.।])\s+/).length, lang).toBeGreaterThanOrEqual(3);
  }
  expect(en.learned).toBe('A draft. Nobody has checked this map. A person has to check the map.');
  expect(en.lead).toContain('A person has to check the map before a shop uses it.');
  // The page counts. It gives no verdict of its own, so these words stand nowhere on it.
  for (const [key, line] of Object.entries(en)) expect(line, key).not.toMatch(/\b(ready|proven|proved?s?|looked up|tested|passed|usable|success\w*|finished|impossible|guarantee\w*|perfect)\b/i);
});
