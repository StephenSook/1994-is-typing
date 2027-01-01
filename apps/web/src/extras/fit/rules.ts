// What we tell a shop about its own program, as one table. Each line names the file of ours that it rests on, and the words in it.
// test/setup/rules.test.ts looks each of them up. A line without a proof does not belong here.
import type { Key } from '../../setup/words/en';

/** `yourWord`: we checked nothing, the owner said so. It is no reason against, and no proof either. */
export type Mark = 'works' | 'yourWord' | 'partly' | 'notFound' | 'notTried';
export type Point = 'screen' | 'key' | 'pcs' | 'own' | 'job' | 'years' | 'letters' | 'files' | 'keys' | 'system' | 'error200' | 'memory' | 'serial' | 'print';
/** `stop`: with this one, leave the program where it is. `wait`: as long as this line stands, nobody can say yes, also not with
    limits. With `missing` something is not there yet, and with `solve` something has to be put right first. */
export interface Rule { point: Point; when: string; mark: Mark; stop?: true; wait?: 'missing' | 'solve'; why: Key; from: { file: string; says: string } }

const from = (file: string, says: string) => ({ file, says });
const PLAN = 'docs/plan/TASKS.md';
const TYPING = 'docs/spikes/2a.md';
const WONT = (says: string) => from(PLAN, says);
const COUNTRIES = 'docs/spikes/w5.md';
const MACHINE = 'emulator/machine.conf';
const PRINTING = 'docs/spikes/2h.md';
const LEARNER = 'docs/learner.md';

export const RULES: readonly Rule[] = [
  { point: 'screen', when: 'letters', mark: 'works', why: 'wLetters', from: from(TYPING, 'It reads the screen and writes keys only through the emulator') },
  { point: 'screen', when: 'pictures', mark: 'notFound', stop: true, why: 'wPictures', from: WONT('pictures instead of text') },
  { point: 'screen', when: 'unsure', mark: 'notTried', why: 'wUnsure', from: WONT('pictures instead of text') },
  { point: 'screen', when: 'failed', mark: 'notTried', wait: 'solve', why: 'wScreenFailed', from: from(TYPING, 'It reads the screen and writes keys only through the emulator') },

  { point: 'key', when: 'no', mark: 'yourWord', why: 'wNoKey', from: from(TYPING, 'The text came out right in four programs') },
  { point: 'key', when: 'yes', mark: 'notFound', stop: true, why: 'wKey', from: WONT('a hardware key') },
  { point: 'key', when: 'unsure', mark: 'notTried', why: 'wUnsure', from: WONT('a hardware key') },
  { point: 'key', when: 'seen', mark: 'notTried', why: 'wKeySeen', from: WONT('missing hardware key') },

  { point: 'pcs', when: 'one', mark: 'works', why: 'wOne', from: from('docs/spikes/2c.md', 'One real save, on one computer') },
  { point: 'pcs', when: 'several', mark: 'notFound', stop: true, why: 'wSeveral', from: from(TYPING, 'That is one try each way, not a proof for a busy shop.') },
  { point: 'pcs', when: 'unsure', mark: 'notTried', why: 'wUnsure', from: WONT('several PCs that write to the same files') },

  { point: 'own', when: 'bought', mark: 'yourWord', why: 'wOwn', from: WONT('who made it and what does the licence say') },
  { point: 'own', when: 'free', mark: 'yourWord', why: 'wOwn', from: WONT('who made it and what does the licence say') },
  { point: 'own', when: 'rent', mark: 'notFound', stop: true, why: 'wRent', from: WONT('a program you only rent') },
  { point: 'own', when: 'unsure', mark: 'notTried', why: 'wUnsure', from: WONT('a program you only rent') },

  { point: 'job', when: 'add', mark: 'works', why: 'wAdd', from: from('docs/spikes/2c.md', 'It is one program, one form and only `add`.') },
  { point: 'job', when: 'change', mark: 'partly', why: 'wChange', from: from('docs/spikes/2c.md', 'No edit, undo, restore, desk work or import.') },

  { point: 'years', when: 'no', mark: 'yourWord', why: 'wYearsOk', from: from(TYPING, 'every typed year with two digits lands in 19xx, in all three programs') },
  { point: 'years', when: 'yes', mark: 'partly', why: 'wYears', from: from(TYPING, '27 becomes 1927') },
  { point: 'years', when: 'unsure', mark: 'notTried', why: 'wUnsure', from: from(TYPING, 'every typed year with two digits lands in 19xx, in all three programs') },

  { point: 'letters', when: 'en', mark: 'works', why: 'wTested', from: from(TYPING, '| Alankar | 437 | All the same | 139 letters |') },
  { point: 'letters', when: 'pt', mark: 'works', why: 'wTested', from: from(COUNTRIES, '| Portuguese, table 850 | fluxo-caixa, 1999, unchanged | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'de', mark: 'works', why: 'wTested', from: from(COUNTRIES, '| German, table 437 | Kiosk 1.2C, rebuilt in 2026 from its source of 1993 | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'nl', mark: 'works', why: 'wTested', from: from(COUNTRIES, '| Dutch, table 437 | Marjan 3.50, 1992, unchanged | 5 of 5 | 5 of 5 |') },
  { point: 'letters', when: 'stored', mark: 'partly', why: 'wStored', from: from(PLAN, 'typed into the emulator, shown on its screen and stored by DOS with the right bytes: English, Spanish, French, German, Portuguese (two tables), Turkish, Polish, Czech, Hungarian, Icelandic, Lithuanian, Greek, Russian, Bulgarian, Ukrainian, Hebrew, Arabic.') },
  { point: 'letters', when: 'rtl', mark: 'partly', wait: 'solve', why: 'wRtl', from: from(PLAN, 'Hebrew and Arabic still need their order and joined shapes handled.') },
  { point: 'letters', when: 'other', mark: 'notFound', stop: true, why: 'wOther', from: WONT('letters we have not proven') },

  { point: 'files', when: 'dbase', mark: 'works', why: 'wDbase', from: from('docs/spikes/2d.md', 'all four are dBase programs with text screens') },
  { point: 'files', when: 'some', mark: 'partly', why: 'wSome', from: from(COUNTRIES, 'Our checker reads tables with rows of one size only.') },
  { point: 'files', when: 'damaged', mark: 'partly', wait: 'solve', why: 'wDamaged', from: from('programs/fluxo/SOURCE.md', '`IMPRESS.DBF` has a broken third row since we got it. Our reader refuses that file.') },
  { point: 'files', when: 'cut', mark: 'partly', wait: 'solve', why: 'wCut', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'unchecked', mark: 'notTried', why: 'wUnchecked', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'apart', mark: 'notTried', why: 'wApart', from: from(LEARNER, 'It does not check indexes, counters and other files of the program. It lists them.') },
  { point: 'files', when: 'other', mark: 'partly', wait: 'missing', why: 'wLayout', from: from(LEARNER, 'It does not make up the layout of a file that is not dBase.') },
  { point: 'files', when: 'unread', mark: 'notTried', wait: 'missing', why: 'wNoFolder', from: from(LEARNER, 'It does not make up the layout of a file that is not dBase.') },

  { point: 'keys', when: 'some', mark: 'works', why: 'wKeys', from: from('docs/spikes/2d.md', 'read the keys and answers from the screen') },
  { point: 'keys', when: 'none', mark: 'notFound', why: 'wNoKeys', from: from(LEARNER, 'the keys that show a saved record') },
  { point: 'keys', when: 'odd', mark: 'notTried', why: 'wOddLetters', from: WONT('letters we have not proven') },

  { point: 'system', when: 'dos', mark: 'works', why: 'wDos', from: from(TYPING, 'The text came out right in four programs') },
  { point: 'system', when: 'windows', mark: 'notFound', stop: true, why: 'wWindows', from: WONT('pictures instead of text') },
  { point: 'system', when: 'none', mark: 'notFound', wait: 'missing', why: 'wNoProgram', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'pick', mark: 'notTried', wait: 'missing', why: 'wPick', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'com', mark: 'notTried', wait: 'solve', why: 'wCom', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'tail', mark: 'notTried', why: 'wTail', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'broken', mark: 'notTried', wait: 'solve', why: 'wBroken', from: from(LEARNER, 'How the program starts, and its letter table.') },
  { point: 'system', when: 'packed', mark: 'notTried', why: 'wPacked', from: WONT('A start-up doctor names known failures in plain words') },

  { point: 'error200', when: 'seen', mark: 'notTried', why: 'wError', from: from(MACHINE, 'cpu_cycles = 20000') },
  { point: 'error200', when: 'said', mark: 'notTried', why: 'wErrorSaid', from: from(MACHINE, 'cpu_cycles = 20000') },

  { point: 'memory', when: 'fits', mark: 'works', why: 'wFits', from: from('programs/dhpos/manifest.json', '"command": "POS.EXE"') },
  { point: 'memory', when: 'more', mark: 'notTried', why: 'wMore', from: from('programs/dhpos/manifest.json', '"command": "POS.EXE"') },
  { point: 'memory', when: 'tooMuch', mark: 'notFound', stop: true, why: 'wTooMuch', from: from(PRINTING, 'It takes 16,880 bytes of DOS memory.') },
  { point: 'memory', when: 'above', mark: 'notTried', why: 'wAbove', from: from('docs/spikes/2d.md', 'all four are dBase programs with text screens') },
  { point: 'memory', when: 'said', mark: 'notTried', why: 'wMemorySaid', from: from(PRINTING, 'It takes 16,880 bytes of DOS memory.') },

  { point: 'serial', when: 'seen', mark: 'partly', why: 'wSerial', from: from(MACHINE, 'serial1 = disabled') },

  { point: 'print', when: 'seen', mark: 'notTried', why: 'wPrint', from: from(PRINTING, 'A normal print of each of our four programs ends as text in our hands') },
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

/** The names of the known start-up troubles, in the order of the sheet. */
export const DOCTOR = ['system', 'memory', 'key', 'error200', 'serial', 'print'] as const satisfies readonly Point[];
