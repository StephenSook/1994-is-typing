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

it('shows every program that was tried, the failed one too, with the numbers of the result file', () => {
  const file = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../../../docs/results/finder.json'), 'utf8')) as { product: { program: string }[]; evaluation: { program: string }[] };
  const tried = readTried();
  expect(tried.map((t) => t.id).sort()).toEqual([...new Set([...file.product, ...file.evaluation].map((p) => p.program)), 'chessclubdb'].sort());
  expect(tried.find((t) => t.id === 'signa')).toMatchObject({ learned: false, test: null, unseen: null, bytes: [93, 158], boxes: [9, 11] });
  expect(tried.find((t) => t.id === 'sccv')).toMatchObject({ learned: true, test: [5, 5], unseen: [5, 5], bytes: [178, 178], person: { keys: 1 } });
  // The sealed one stands in a file of its own.
  expect(tried.find((t) => t.sealed)).toEqual({ id: 'chessclubdb', name: 'ChessClubDB', year: 1989, home: 'https://github.com/smakonin/ChessClubDB', learned: false, sealed: true, test: null, unseen: null, bytes: null, boxes: [6, 6], person: { keys: 4, answers: 1, texts: 0, layout: false } });
});

it('says on every card that it is an earlier run, so a stored pass is not read as the live run', () => {
  const cards = renderToStaticMarkup(createElement(Others, { tried: readTried(), words: say('en', en) })).split('<li').slice(1);
  expect(cards.length).toBe(readTried().length);
  expect(cards.some((c) => c.includes('Learned. Every check passed.'))).toBe(true);
  for (const card of cards) expect(card).toContain('Earlier run on our computer');
});
