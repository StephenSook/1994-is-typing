// What we tell a shop about its own program, as one table. Each line names the file of ours that it rests on, and the words in it.
// test/setup/rules.test.ts looks each of them up. A line without a proof does not belong here.
import type { Key } from '../../setup/words/en';

/** `said`: the person's own answer. `looked`: what stands in the files. `open`: what we could not read or check. None of them is better than another. */
export type Mark = 'stops' | 'open' | 'said' | 'looked';
/** Every topic of the sheet, in its order. */
export const POINTS = ['known', 'system', 'files', 'screen', 'keys', 'letters', 'key', 'pcs', 'own', 'job', 'years', 'memory', 'error200', 'serial', 'print'] as const;
export type Point = (typeof POINTS)[number];
export interface Rule { point: Point; when: string; mark: Mark; why: Key; from: { file: string; says: string } }

const from = (file: string, says: string) => ({ file, says });
const PLAN = 'docs/plan/TASKS.md';
const TYPING = 'docs/spikes/2a.md';
const WONT = (says: string) => from(PLAN, says);
const COUNTRIES = 'docs/spikes/w5.md';
const MACHINE = 'emulator/machine.conf';
const PRINTING = 'docs/spikes/2h.md';
const LEARNER = 'docs/learner.md';

export const RULES: readonly Rule[] = [
  { point: 'screen', when: 'seen', mark: 'looked', why: 'wSeen', from: from(TYPING, 'It reads the screen and writes keys only through the emulator') },
  { point: 'screen', when: 'letters', mark: 'said', why: 'wLetters', from: from(TYPING, 'It reads the screen and writes keys only through the emulator') },
  { point: 'screen', when: 'pictures', mark: 'stops', why: 'wPictures', from: WONT('pictures instead of text') },
  { point: 'screen', when: 'unsure', mark: 'said', why: 'wUnsure', from: WONT('pictures instead of text') },
  { point: 'screen', when: 'error', mark: 'open', why: 'wErrorShown', from: WONT('A start-up doctor names known failures in plain words') },
  { point: 'screen', when: 'failed', mark: 'open', why: 'wScreenFailed', from: from(TYPING, 'It reads the screen and writes keys only through the emulator') },

  { point: 'key', when: 'no', mark: 'said', why: 'wNoKey', from: from(TYPING, 'The text came out right in four programs') },
  { point: 'key', when: 'yes', mark: 'stops', why: 'wKey', from: WONT('a hardware key') },
  { point: 'key', when: 'unsure', mark: 'said', why: 'wUnsure', from: WONT('a hardware key') },
  { point: 'key', when: 'seen', mark: 'open', why: 'wKeySeen', from: WONT('missing hardware key') },

  { point: 'pcs', when: 'one', mark: 'said', why: 'wOne', from: from('docs/spikes/2c.md', 'One real save, on one computer') },
  { point: 'pcs', when: 'several', mark: 'stops', why: 'wSeveral', from: from(TYPING, 'That is one try each way, not a proof for a busy shop.') },
  { point: 'pcs', when: 'unsure', mark: 'said', why: 'wUnsure', from: WONT('several PCs that write to the same files') },

  { point: 'own', when: 'bought', mark: 'said', why: 'wOwn', from: WONT('who made it and what does the licence say') },
  { point: 'own', when: 'free', mark: 'said', why: 'wOwn', from: WONT('who made it and what does the licence say') },
  { point: 'own', when: 'rent', mark: 'stops', why: 'wRent', from: WONT('a program you only rent') },
  { point: 'own', when: 'unsure', mark: 'said', why: 'wUnsure', from: WONT('a program you only rent') },

  { point: 'job', when: 'add', mark: 'said', why: 'wAdd', from: from('docs/spikes/2c.md', 'It is one program, one form and only `add`.') },
  { point: 'job', when: 'change', mark: 'stops', why: 'wChange', from: from('docs/spikes/2c.md', 'No edit, undo, restore, desk work or import.') },

  { point: 'years', when: 'no', mark: 'said', why: 'wYearsOk', from: from(TYPING, 'every typed year with two digits lands in 19xx, in all three programs') },
  { point: 'years', when: 'yes', mark: 'said', why: 'wYears', from: from(TYPING, '27 becomes 1927') },
  { point: 'years', when: 'unsure', mark: 'said', why: 'wUnsure', from: from(TYPING, 'every typed year with two digits lands in 19xx, in all three programs') },

  { point: 'letters', when: 'en', mark: 'said', why: 'wTested', from: from(TYPING, '| Alankar | 437 | All the same | 139 letters |') },
  { point: 'letters', when: 'pt', mark: 'said', why: 'wTested', from: from(COUNTRIES, '| Portuguese, table 850 | fluxo-caixa, 1999, unchanged | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'de', mark: 'said', why: 'wTested', from: from(COUNTRIES, '| German, table 437 | Kiosk 1.2C, rebuilt in 2026 from its source of 1993 | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'nl', mark: 'said', why: 'wTested', from: from(COUNTRIES, '| Dutch, table 437 | Marjan 3.50, 1992, unchanged | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'stored', mark: 'said', why: 'wStored', from: from(PLAN, 'typed into the emulator, shown on its screen and stored by DOS with the right bytes: English, Spanish, French, German, Portuguese (two tables), Turkish, Polish, Czech, Hungarian, Icelandic, Lithuanian, Greek, Russian, Bulgarian, Ukrainian, Hebrew, Arabic.') },
  { point: 'letters', when: 'rtl', mark: 'stops', why: 'wRtl', from: from(PLAN, 'Hebrew and Arabic still need their order and joined shapes handled.') },
  { point: 'letters', when: 'other', mark: 'stops', why: 'wOther', from: WONT('letters we have not proven') },

  { point: 'known', when: 'same', mark: 'looked', why: 'wSame', from: from(TYPING, 'The text came out right in four programs') },
  { point: 'known', when: 'changed', mark: 'open', why: 'wChanged', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'known', when: 'lacks', mark: 'open', why: 'wLacks', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'known', when: 'unchecked', mark: 'open', why: 'wUnchecked', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },

  { point: 'files', when: 'opened', mark: 'looked', why: 'wOpened', from: from('docs/spikes/2d.md', 'all four are dBase programs with text screens') },
  { point: 'files', when: 'twice', mark: 'open', why: 'wTwice', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'twins', mark: 'open', why: 'wTwins', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'maybe', mark: 'open', why: 'wMaybe', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'noMemo', mark: 'open', why: 'wNoMemo', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'noTable', mark: 'open', why: 'wNoTable', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'some', mark: 'open', why: 'wSome', from: from(COUNTRIES, 'Our checker reads tables with rows of one size only.') },
  { point: 'files', when: 'damaged', mark: 'open', why: 'wDamaged', from: from('programs/fluxo/SOURCE.md', '`IMPRESS.DBF` has a broken third row since we got it. Our reader refuses that file.') },
  { point: 'files', when: 'cut', mark: 'open', why: 'wCut', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'unread', mark: 'open', why: 'wUnread', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'unchecked', mark: 'open', why: 'wUnchecked', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'other', mark: 'looked', why: 'wLayout', from: from(LEARNER, 'It does not make up the layout of a file that is not dBase.') },

  { point: 'keys', when: 'some', mark: 'looked', why: 'wKeys', from: from('docs/spikes/2d.md', 'read the keys and answers from the screen') },
  { point: 'keys', when: 'none', mark: 'open', why: 'wNoKeys', from: from(LEARNER, 'the keys that show a saved record') },
  { point: 'keys', when: 'odd', mark: 'open', why: 'wOddLetters', from: WONT('letters we have not proven') },

  { point: 'system', when: 'dos', mark: 'looked', why: 'wDos', from: from(TYPING, 'The text came out right in four programs') },
  { point: 'system', when: 'windows', mark: 'stops', why: 'wWindows', from: WONT('pictures instead of text') },
  { point: 'system', when: 'maybeWindows', mark: 'open', why: 'wMaybeWindows', from: WONT('pictures instead of text') },
  { point: 'system', when: 'unread', mark: 'open', why: 'wUnread', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'none', mark: 'looked', why: 'wNoProgram', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'pick', mark: 'open', why: 'wPick', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'com', mark: 'open', why: 'wCom', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'tail', mark: 'open', why: 'wTail', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'broken', mark: 'open', why: 'wBroken', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'packed', mark: 'open', why: 'wPacked', from: WONT('A start-up doctor names known failures in plain words') },

  { point: 'error200', when: 'seen', mark: 'open', why: 'wError', from: from(MACHINE, 'cpu_cycles = 20000') },

  { point: 'memory', when: 'fits', mark: 'looked', why: 'wFits', from: from('programs/dhpos/manifest.json', '"command": "POS.EXE"') },
  { point: 'memory', when: 'more', mark: 'open', why: 'wMore', from: from('programs/dhpos/manifest.json', '"command": "POS.EXE"') },
  { point: 'memory', when: 'tooMuch', mark: 'stops', why: 'wTooMuch', from: from(PRINTING, 'It takes 16,880 bytes of DOS memory.') },
  { point: 'memory', when: 'above', mark: 'open', why: 'wAbove', from: from('docs/spikes/2d.md', 'all four are dBase programs with text screens') },
  { point: 'memory', when: 'said', mark: 'open', why: 'wMemorySaid', from: from(PRINTING, 'It takes 16,880 bytes of DOS memory.') },

  { point: 'serial', when: 'seen', mark: 'open', why: 'wSerial', from: from(MACHINE, 'serial1 = disabled') },

  { point: 'print', when: 'seen', mark: 'open', why: 'wPrint', from: from(PRINTING, 'A normal print of each of our four programs ends as text in our hands') },
];

/** Asked for by hand. Everything else comes out of the files. */
export const QUESTIONS = {
  screen: ['letters', 'pictures', 'unsure'], key: ['no', 'yes', 'unsure'], pcs: ['one', 'several', 'unsure'], own: ['bought', 'free', 'rent', 'unsure'],
  job: ['add', 'change'], years: ['no', 'yes', 'unsure'],
} as const satisfies Partial<Record<Point, readonly string[]>>;
export type Asked = keyof typeof QUESTIONS;

/** Language of the names in the program, and the line of the table that holds for it. */
export const LETTERS = {
  en: 'en', pt: 'pt', de: 'de', nl: 'nl', es: 'stored', fr: 'stored', tr: 'stored', pl: 'stored', cs: 'stored', hu: 'stored', is: 'stored', lt: 'stored',
  el: 'stored', ru: 'stored', bg: 'stored', uk: 'stored', he: 'rtl', ar: 'rtl', other: 'other',
} as const;
export type Letters = keyof typeof LETTERS;
