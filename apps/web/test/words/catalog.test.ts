import { expect, it } from 'vitest';
import { JobKind, JobState } from '@1994/contract';
import { en, type Key, type Words } from '../../src/words/en';
import { languages, loadPack, wordsFor, type Pack } from '../../src/words';
import { reviewHashes } from '../../src/words/review';

const keys = Object.keys(en) as Key[];
const packs = await Promise.all(languages.map(loadPack));
const forms = (line: Words[Key]): string[] => typeof line === 'string' ? [line] : Object.values(line);
const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every_language_has_every_key', () => {
  expect([...languages].sort().join(' ')).toBe('ar bg cs de el en es fa fr he hi hu it nl pl pt-BR ru sr tr uk');
  expect(keys).toEqual(expect.arrayContaining([...JobKind.options, ...JobState.options]));
  for (const [i, pack] of packs.entries()) {
    expect(pack.lang).toBe(languages[i]);
    expect(Object.keys(pack.words).sort(), pack.lang).toEqual([...keys].sort());
    for (const key of keys) {
      const line = pack.words[key];
      expect(typeof line, key).toBe(typeof en[key]);
      for (const value of forms(line)) expect(value.trim(), pack.lang + key).not.toBe('');
      if (typeof line !== 'string') {
        expect(Object.keys(line).sort(), pack.lang).toEqual(new Intl.PluralRules(pack.lang).resolvedOptions().pluralCategories.sort());
      }
    }
  }
});

it('offline_words_exist_in_every_language', () => {
  for (const { lang, words } of packs) {
    for (const key of ['offline', 'waiting_on_phone', 'sendLater', 'phoneOnly', 'machine_wait', 'refreshing'] as const) {
      expect(words[key].trim()).toBeTruthy();
      if (lang !== 'en') expect(words[key], lang).not.toBe(en[key]);
    }
  }
});

it('placeholders_are_the_same_in_every_language', () => {
  for (const { lang, words } of packs) for (const key of keys) {
    for (const line of forms(words[key])) expect(slots(line), lang + key).toEqual(slots(forms(en[key])[0]!));
  }
});

it('no long dashes or curly quotes', () => {
  for (const { lang, words } of packs) for (const key of keys) {
    for (const line of forms(words[key])) expect(line, lang + key).not.toMatch(/[\u2012-\u2015\u2018-\u201f]/u);
  }
});

// The rule is for long words. A button that is one short word in English, such as Save, has room for 18 letters.
const ROOM = 18;
it('long_words_stay_under_140_percent', () => {
  const letters = (text: string) => text.replace(/\{\w+\}/g, '').match(/\p{L}/gu)?.length ?? 0;
  const over: string[] = [];
  for (const { lang, words } of packs) for (const key of keys) {
    if (!key.startsWith('button')) continue;
    const size = letters(String(words[key]));
    const base = letters(String(en[key]));
    if (size > Math.max(ROOM, base * 1.4)) over.push(`${lang} ${key} ${words[key]} (${size}/${base})`);
  }
  expect(keys.filter(k => k.startsWith('button')).length).toBeGreaterThan(15);
  expect(over).toEqual([]);
});

it('draft_language_shows_english_beside_the_important_lines', () => {
  for (const pack of packs) {
    const { t, draft } = wordsFor(pack);
    if (pack.lang === 'en') {
      expect(draft).toBe(false);
      continue;
    }
    expect(pack.checked).toBeNull();
    expect(draft).toBe(true);
    for (const key of ['saved', 'refused', 'unsure'] as const) {
      expect(pack.words[key]).not.toBe(en[key]);
      expect(t(key)).toContain(pack.words[key]);
      expect(t(key)).toContain(en[key]);
    }
    expect(t('idle')).toBe(pack.words.idle);
  }
});

it('changed_english_takes_the_mark_away', async () => {
  expect(reviewHashes(en)).toEqual((await import('./english.json')).default);
  const pack = await loadPack('es');
  const checked = { date: '2025-01-01', english: reviewHashes(en), local: reviewHashes(pack.words) };
  const reviewed: Pack = { ...pack, checked };
  expect(wordsFor(reviewed).draft).toBe(false);
  expect(wordsFor(reviewed).t('refused')).toBe(pack.words.refused);
  const english = reviewHashes({ ...en, idle: 'Changed' });
  const stale = wordsFor({ ...reviewed, checked: { ...checked, english } });
  expect(stale.draft).toBe(true);
  expect(stale.t('refused')).toContain(en.refused);
  expect(wordsFor({ ...reviewed, words: { ...pack.words, idle: 'Cambio' } }).draft).toBe(true);
  expect(Object.keys(checked.english)).toEqual(keys);
});

it('falls back to English when a key is absent at runtime', async () => {
  const pack = await loadPack('de');
  const words = { ...pack.words };
  Reflect.deleteProperty(words, 'idle');
  expect(wordsFor({ ...pack, words }).t('idle')).toBe(en.idle);
});
