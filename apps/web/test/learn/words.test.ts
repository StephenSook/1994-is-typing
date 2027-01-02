// @vitest-environment node
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { readTried } from '../../src/learn/build';
import { Others } from '../../src/learn/Others';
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
    // The same sentence ends the good result and the result with something open.
    const last = (line: string) => line.split(/(?<=[.।])\s+/).at(-1)!;
    expect(last(words.learned), lang).toBe(last(words.unproven));
    expect(words.lead.split(/(?<=[.।])\s+/).length, lang).toBeGreaterThanOrEqual(3);
  }
  expect(en.learned).toContain('A person has to check the map.');
  expect(en.lead).toContain('A person has to check the map before a shop uses it.');
  for (const key of ['title', 'lead', 'rough', 'learned', 'notLearned', 'unproven', 'good', 'never', 'test', 'unseen'] as const) expect(en[key]).not.toMatch(/\b(never|can't|cannot|impossible|always|guarantee\w*|proves?|perfect)\b/i);
});

it('shows every program that was tried, the failed one too, with the numbers of the result file', () => {
  type Rows = { program: string; published: boolean; final: { saved: string } }[];
  const { product, evaluation, practice } = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../docs/results/finder.json'), 'utf8')) as Record<'product' | 'evaluation' | 'practice', Rows>;
  const [tried, file] = [readTried(), [...product, ...evaluation, ...practice]];
  expect(practice.length).toBeGreaterThan(2);
  expect(tried.map((t) => t.id).sort()).toEqual([...new Set(file.map((p) => p.program))].sort());
  for (const { program, published, final } of file) expect(tried.find((t) => t.id === program), program).toMatchObject({ learned: published, test: /^\d+ of \d+$/.test(final.saved) ? final.saved.split(' of ').map(Number) : null });
  expect(tried.find((t) => t.id === 'signa')).toMatchObject({ learned: false, test: null, unseen: null, bytes: [93, 158], boxes: [9, 11] });
  expect(tried.find((t) => t.id === 'sccv')).toMatchObject({ learned: true, test: [5, 5], unseen: [5, 5], bytes: [178, 178], person: { keys: 1, uncounted: true } });
  // The card of the blind test tells its last run, and that the first test failed.
  expect(tried.find((t) => t.blind)).toMatchObject({ id: 'chessclub', name: 'ChessClubDB', year: 1989, home: 'https://github.com/smakonin/ChessClubDB', boxes: [6, 6] });
  expect(tried.filter((t) => t.ourOwn).map((t) => t.name)).toEqual(['Club', 'Boats']);
});

it('says on every card that it is an earlier run, so a stored pass is not read as the live run', () => {
  const cards = renderToStaticMarkup(createElement(Others, { tried: readTried(), words: say('en', en) })).split('<li').slice(1);
  expect(cards.length).toBe(readTried().length);
  expect(cards.some((c) => c.includes('A draft. Ten new records were saved and shown again. A person has to check the map.'))).toBe(true);
  for (const card of cards) expect(card).toContain('Earlier run on our computer, with an older version');
  // The rows of before have no count of the keys that were allowed. That is no count of zero.
  expect(cards.filter((c) => c.includes('How many keys were allowed was not counted then.')).length).toBe(readTried().filter((t) => t.person.uncounted).length);
  // No card says more than what the ten records showed.
  expect(cards.join('')).not.toContain('Every check passed');
});
