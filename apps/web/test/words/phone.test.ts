import { expect, it } from 'vitest';
import { initial, receive } from '../../src/phone/store';
import { add, answered, event, snapshot } from '../phone/recorded';
import { en } from '../../src/words/en';
import { loadWords, isolate, chooseLanguage, browserLanguage, oldScreen, oldWords, input } from '../../src/words';

const base = receive(initial(add.shopId), snapshot, 0);
const page = answered(base, event('job-saved', 'job'));
const english = await loadWords('en');
const program = { name: 'KASSE', year: 1988, yearProof: 'manual' };

it('saved_only_for_a_checked_cloud_job', () => {
  expect(Object.entries(en).filter(([, line]) => /\bsaved\b/i.test(JSON.stringify(line))).map(([key]) => key).sort())
    .toEqual(['saved', 'saved_at', 'saved_in_browser', 'saved_on']);
  expect(en.saved).toBe('Saved');
  expect(en.saved_in_browser).toBe('Saved in this browser');
  expect(en.read_back).toBe('Read back on the screen');
  const job = page.jobs.get(add.id)!;
  const status = english.status;
  expect(status(page, add.id).title).toBe('Saved');
  expect(status(page, add.id, { offline: true })).toMatchObject({ title: 'Saved', offline: true });
  for (const mode of ['cloud', 'old_pc', 'practice'] as const) {
    const receipt = { ...job.receipt!, place: mode };
    const next = answered(base, { ...job, receipt }, { reading: { mode } });
    const shown = status(next, add.id, { mode, stored: new Set([add.id]) });
    expect(shown.title).toBe({ cloud: en.saved, practice: en.saved_in_browser, old_pc: en.read_back }[mode]);
    if (mode !== 'cloud') {
      if (mode === 'old_pc') expect(shown.more).toBeUndefined();
      expect(shown.more ?? '').not.toContain(en.add);
      expect(status(answered(base, { ...job, receipt }), add.id).title).toBe(en.unsure);
    }
    if (mode === 'practice') expect(status(next, add.id, { mode }).title).toBe(en.practice);
  }
  // A message says it and no answer did, and then an answer with the receipt of something else.
  expect(status(receive(base, { ...event('job-saved', 'job'), seq: 2 }, 1), add.id).title).toBe(en.checking);
  expect(status(answered(base, { ...job, receipt: { ...job.receipt!, jobId: crypto.randomUUID() } }), add.id).title).toBe(en.unsure);
});

it('uses receipt counts and only a proven year', () => {
  const job = page.jobs.get(add.id)!;
  const receipt = { ...job.receipt!, rowsBefore: 23, rowsAfter: 24 };
  const saved = answered(base, { ...job, receipt });
  expect(english.status(saved, add.id).more).toBe("Found in the shop's file. 1 new row. 23 old rows the same.");
  const typing = receive(base, { ...event('job-typing', 'job'), seq: 2 }, 1);
  const title = (yearProof: string) => english.status(typing, add.id, {}, { name: 'KASSE', year: 1988, yearProof }).title;
  expect(title('')).toBe('The old program is typing');
  expect(title('manual')).toBe('1988 is typing');
});

it('queue_plurals', async () => {
  for (const [lang, counts, nouns] of [
    ['pl', [0, 1, 2, 5, 12, 22], ['wpisów', 'wpis', 'wpisy', 'wpisów', 'wpisów', 'wpisy']],
    // The Arabic line puts the number after a colon, so its noun stays the same.
    ['ar', [0, 1, 2, 3, 11, 100], ['الإدخالات', 'الإدخالات', 'الإدخالات', 'الإدخالات', 'الإدخالات', 'الإدخالات']],
    ['ru', [0, 1, 2, 5, 12, 22], ['записей', 'запись', 'записи', 'записей', 'записей', 'записи']],
    ['cs', [0, 1, 2, 5, 12, 22], ['záznamů', 'záznam', 'záznamy', 'záznamů', 'záznamů', 'záznamů']],
  ] as const) {
    const { t, number } = await loadWords(lang);
    counts.forEach((count, i) => {
      const line = t('queue', { count });
      expect(line).toContain(number(count));
      expect(line.split(/\s/)).toContain(nouns[i]);
    });
  }
});

it('a_name_never_turns_the_sentence_around', () => {
  const name = 'שרה (AB-12/5)';
  expect(isolate(name)).toBe('\u2068' + name + '\u2069');
  expect(english.t('typingBox', { label: name })).toContain(isolate(name));
  expect(isolate('A\u2069\u202eB')).toBe(isolate('AB'));
  expect(isolate('A\nשרה')).toBe(isolate('A') + '\n' + isolate('שרה'));
  expect(english.list([name, 'Jan'])).toContain(isolate(name));
});

it('shows the draft notice and the limit on writing Hindi names', async () => {
  const hi = await loadWords('hi');
  expect(hi.draftLabel).toBe(hi.t('draft'));
  expect(english.draftLabel).toBeUndefined();
  expect(hi.t('alphabet')).toContain('अक्षर');
});

it('keeps the program language separate from dates and numbers', async () => {
  const de = await loadWords('de');
  expect(de.number(1234.5)).toBe('1.234,5');
  expect(de.date(new Date('2025-05-06T23:00:00Z'), { timeZone: 'Europe/Berlin' })).toBe('7.5.2025');
  expect(de.problem({ code: 'required' }, { label: 'Descrição', box: {} }, program)).toContain(isolate('Descrição'));
});

it('phone_mirrors_and_old_screen_does_not', async () => {
  const root = document.createElement('html');
  for (const lang of ['he', 'ar', 'fa', 'hi', 'en'] as const) {
    const words = await loadWords(lang);
    words.apply(root);
    expect(root.lang).toBe(lang);
    expect(root.dir).toBe(['he', 'ar', 'fa'].includes(lang) ? 'rtl' : 'ltr');
    expect(oldScreen('pt')).toEqual({ dir: 'ltr', lang: 'pt' });
    expect(oldWords('pt')).toEqual({ dir: 'auto', lang: 'pt' });
    expect(input.dir).toBe('auto');
  }
});

it('uses browser preferences until a reader chooses a language', async () => {
  expect(browserLanguage(['ja', 'pt-PT', 'es'])).toBe('pt-BR');
  expect(browserLanguage(['xx'])).toBe('en');
  try {
    expect((await chooseLanguage('he')).lang).toBe('he');
    expect(browserLanguage(['de'])).toBe('he');
  } finally {
    await chooseLanguage(null);
  }
  expect(browserLanguage(['de-AT'])).toBe('de');
});

it('an entry that the old program never got says why', () => {
  const dropped = receive(base, { ...event('job-dropped', 'job'), seq: 2 }, 1);
  expect(english.status(dropped, add.id)).toMatchObject({ title: 'Not typed in', more: 'This copy of the shop has ended.' });
});

it('a box that needs a fix names the old program, the letter and the room', () => {
  const plain = (text: string) => text.replace(/[\u2068\u2069]/g, '');
  const box = { label: 'Name', box: { mask: '(9999)999-9999' } };
  expect(plain(english.problem({ code: 'letter', at: 2, letter: '\u0142' }, box, program))).toBe('1988 has no letter \u0142');
  expect(plain(english.problem({ code: 'letter', at: 2, letter: '\u0142' }, box, { ...program, yearProof: '' }))).toBe('KASSE has no letter \u0142');
  expect(plain(english.problem({ code: 'length', bytes: 38, limit: 35 }, box, program))).toBe('Too long by 3. 1988 has room for 35.');
  expect(plain(english.problem({ code: 'mask' }, box, program))).toBe('Follow the pattern (0000)000-0000.');
});

it('back_online_is_only_said_offline', () => {
  const title = '2 waiting on this phone';
  expect(english.status(base, 'new', { waiting: 2, offline: true })).toMatchObject({ title, more: en.sendLater });
  // The entry is on its way. Nothing is wrong with this phone.
  expect(english.status(base, 'new', { waiting: 2 })).toMatchObject({ title, more: undefined });
});
