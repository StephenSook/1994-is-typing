// The words of /by-hand, the line that says what to do next, and the list of a whole series.
import { expect, it } from 'vitest';
import { CARDS } from '../../../src/extras/versus/cards';
import { formGuide, guide } from '../../../src/extras/versus/guide';
import { fileOf, nameOf, type Run } from '../../../src/extras/versus/run';
import { openRuns } from '../../../src/extras/versus/runs';
import { say } from '../../../src/extras/versus/words';
import { en, type Key } from '../../../src/extras/versus/words/en';
import { approve, BOXES } from '../../../src/local/sccv';
import { languages } from '../../../src/words';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];
it('every language has every line, with the same places for words, and no line promises or compares', async () => {
  expect(languages.length).toBe(20);
  // "Times help was needed" counts, and compares nothing.
  for (const line of Object.values({ ...en, helps: '' })) expect(line).not.toMatch(/\b(never|can't|cannot|impossible|always|guarantee\w*|proves?|perfect|faster|slower|better|times)\b/i);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../../src/extras/versus/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words).sort(), lang).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    expect(say(lang, words).draft).toBe(true);
  }
});

it('the line names the key for every place', () => {
  const wish = { number: '23', taken: [], values: approve(CARDS[0]!).values! };
  const line = (at: string) => guide({ at } as never, wish, say('en', en).t, (key) => key).replace(/[\u2066-\u2069]/g, '');
  const inBox = (key: string) => guide({ at: 'box', box: BOXES.find((b) => b.key === key)! }, wish, say('en', en).t, (k) => k).replace(/[\u2066-\u2069]/g, '');
  expect(line('code')).toBe('Type 23, the next free number. Then press Enter.');
  expect(line('right')).toBe('Press S when all of it is right, or N to go back.');
  expect(inBox('name')).toBe('name: type SAMPLE, ROSA. Then press Enter.');
  expect(inBox('phone')).toBe('phone: type 00195550140. It goes on by itself.');
  expect(inBox('rg')).toBe('rg: nothing to type. Press Enter.');
  const inForm = (step: Parameters<typeof formGuide>[0]) => formGuide(step, say('en', en).t, (k) => k, { more: 'More', save: 'Save' }).replace(/[\u2066-\u2069]/g, '');
  expect([inForm({ at: 'box', key: 'name', value: 'SAMPLE, ROSA' }), inForm({ at: 'box', key: 'rg', value: '' }), inForm({ at: 'more' }), inForm({ at: 'save' })]).toEqual(['name: SAMPLE, ROSA', 'rg: nothing', 'Press More.', 'Press Save.']);
  expect(guide(undefined, wish, say('en', en).t, String)).toBe('');
});

it('a run stays in the list from its start, and the file has no name in it', () => {
  const kept = new Map<string, string>();
  const runs = openRuns({ getItem: (n) => kept.get(n) ?? null, setItem: (n, v) => void kept.set(n, v), removeItem: (n) => void kept.delete(n) });
  const run: Run = { id: '12345678-aaaa', day: '2027-01-03', card: 14, first: 'form', touch: false, left: [] };
  runs.put(run); runs.put({ ...run, id: 'b' }); runs.put({ ...run, touch: true });
  expect(runs.all().map((r) => [r.id, r.touch])).toEqual([['12345678-aaaa', true], ['b', false]]);
  expect(nameOf(runs.all())).toBe('by-hand-12345678.json');
  expect(Object.keys(JSON.parse(new TextDecoder().decode(fileOf([run]))).runs[0]).sort()).toEqual(['card', 'day', 'first', 'id', 'left', 'touch']);
  kept.set('1994:by-hand', '{broken');
  expect(runs.all()).toEqual([]);
});
