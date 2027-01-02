// @vitest-environment node
import { expect, it } from 'vitest';
import { say, tableFor, type Table } from '../../src/desk/history/words';
import { en, type Key } from '../../src/desk/history/words/en';
import { languages } from '../../src/words';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every language of the site has every line, with the same places for words', async () => {
  expect(languages).toHaveLength(20);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../src/desk/history/words/${lang}.ts`) as { default: Table };
    expect(await tableFor(lang), lang).toBe(words);
    expect(Object.keys(words).sort(), lang).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key].trim(), `${lang} ${key}`).not.toBe('');
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    // A sentence that is still the English one was forgotten.
    expect((Object.keys(en) as Key[]).filter((key) => en[key].includes(' ') && words[key] === en[key]), lang).toEqual([]);
  }
});

it('numbers go through the formatter of the page', () => {
  expect(say(en, (n) => `<${n}>`)('copy', { n: 1200 })).toBe('Copy <1200>');
});
