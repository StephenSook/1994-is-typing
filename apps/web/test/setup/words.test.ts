// @vitest-environment node
import { expect, it } from 'vitest';
import { RULES } from '../../src/extras/fit/rules';
import { say } from '../../src/setup/words';
import { en, type Key } from '../../src/setup/words/en';
import { languages } from '../../src/words';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every language of the site has every line, with the same places for words', async () => {
  expect(languages.length).toBe(20);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../src/setup/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words), lang).toEqual(Object.keys(en));
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key].trim(), `${lang} ${key}`).not.toBe('');
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    // The grid tells five marks apart by their words too.
    expect(new Set([words.markWorks, words.markYourWord, words.markPartly, words.markNotFound, words.markNotTried]).size, lang).toBe(5);
    // Nobody has run the shop's program, so the heading never says the plain word of a tested point.
    for (const answer of [words.works, words.limits]) expect(answer.toLocaleLowerCase(lang).split(/[ ,\u060c]+/)[0], lang).not.toBe(words.markWorks.toLocaleLowerCase(lang).split(' ')[0]);
    expect(new Set([words.works, words.limits, words.leave, words.unknown]).size, lang).toBe(4);
    expect(words.removeFolder, lang).not.toBe(words.removeScreen);
    expect(say(lang, words).draft).toBe(true);
  }
  expect(say('ar', en).t('wFits', { what: 'A.EXE', n: 12, of: 500 })).toMatch(/\u2068\S+ KB\u2069/);
  expect(say('en', en).draft).toBe(false);
});

/** What the first word of "Should work" was in each language. Nobody has started the shop's program, so the page may not say it. */
const TOO_STRONG = /^(Should|يُفترض|Би трябвало|Mělo|Sollte|Μάλλον|Debería|باید|Ça devrait|אמור|चलना|Valószínűleg|Dovrebbe|Zou|Powinno|Deve|Должно|Требало|Çalış|Sınırlarla çalış|Має)/;
it('no language promises that the program works, or that a year is right: we never started it', async () => {
  expect(TOO_STRONG.test('Should work')).toBe(true);
  for (const lang of languages) {
    const words = lang === 'en' ? en : (await import(`../../src/setup/words/${lang}.ts`) as { default: Record<Key, string> }).default;
    for (const key of ['works', 'limits'] as const) expect(words[key], lang).not.toMatch(TOO_STRONG);
    // What our tests gave, and then that this program was not in them.
    expect(words.wYearsOk.split(/[.\u0964]/).filter((part) => part.trim()), lang).toHaveLength(2);
  }
  expect(en.wYearsOk).toMatch(/wrong century.*not tested/);
  for (const point of ['years', 'key']) expect(RULES.find((r) => r.point === point && r.when === 'no')!.mark, point).toBe('yourWord');
});
