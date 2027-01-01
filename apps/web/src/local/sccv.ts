// The customer form of SCCV, as the practice copy types and checks it. Rows and columns count from 0.
// Every place was read from the running program and every column from its own file, CVBCLIEN.DBF.
import type { BookTable, BoxRule, Form, FormMap, LetterMap, SideChange, Vals } from '@1994/contract';
import type { Checked } from '../phone/rules';
import form from '../../../../programs/sccv/form.json';

type Problem = Checked['problems'][number];

const letters: LetterMap = {
  table: 'cp860', tableSha: 'cf961b1029250876923555e4c303325a84da68c667b8d7c20ce1a3c583678620',
  proof: 'words', evidenceId: 'docs/spikes/practice.md', order: 'logical', shaped: false,
};

/** One box as the driver sees it. `pattern`: 9 and X are places for a letter, the program prints the rest itself. */
interface OldBox { key: string; at: [number, number, number]; column: string; pattern?: string; kind?: 'number' | 'date'; required?: true; choices?: string[] }

// The program compares the state with this list, "Al" with a small l included. So it can never take AL.
const STATES = 'AC,AM,AP,BA,CE,DF,ES,FN,GO,MA,MG,MS,MT,PA,PB,PE,PI,PR,RJ,RN,RO,RR,RS,RC,SE,SP'.split(',');

/** In the order the program asks for them. */
export const BOXES: readonly OldBox[] = [
  { key: 'name', at: [9, 22, 35], column: 'NOMCLI', required: true },
  { key: 'address', at: [10, 22, 45], column: 'ENDCLI' },
  { key: 'city', at: [11, 22, 20], column: 'CIDCLI' },
  { key: 'postcode', at: [12, 22, 9], column: 'CEPCLI', pattern: '99999-999', kind: 'number', required: true },
  { key: 'state', at: [13, 22, 2], column: 'UFCLI', required: true, choices: STATES },
  { key: 'phone', at: [14, 22, 14], column: 'TELCLI', pattern: '(XXXX)XXX-XXXX' },
  { key: 'rg', at: [15, 22, 13], column: 'RGCLI', pattern: 'XXX.XXX.XXX-X' },
  { key: 'cic', at: [16, 22, 15], column: 'CICCLI', pattern: 'XXXXXXXXXXX-XXX' },
  { key: 'birthday', at: [17, 22, 8], column: 'NASCLI', pattern: '99/99/99', kind: 'date' },
  // S opens a second form that this copy does not type, so only N goes in.
  { key: 'group', at: [16, 64, 1], column: 'CONSOR', required: true, choices: ['N'] },
];
/** What nobody is asked for: the same value in every new record. */
const FIXED = new Map(form.fields.flatMap((f) => ('fixed' in f && f.fixed ? [[f.key, f.fixed] as const] : [])));
/** The box that holds the number of the customer. */
export const KEY = form.rowKey.box;
/** The number of the customer, and today's date, which the program fills in by itself. */
export const CODE: [number, number, number] = [8, 22, 5];
export const TODAY: [number, number, number] = [13, 56, 8];
/** The line the program asks its questions on. */
export const QUESTIONS: [number, number, number] = [23, 12, 68];

const FILE = 'CVBCLIEN.DBF';
const rule = ({ key, at, column, kind, required, choices }: OldBox): BoxRule => ({
  key, screen: 'customer', at, column, required: !!required, maxBytes: at[2], letters: 'capitals', readBack: 'trimmed',
  ...(choices && { choices }),
  // The file keeps the marks of a pattern as letters, so the checker compares them as letters. Only the postcode is a number there.
  ...(kind === 'number' && { number: { decimal: ',', places: 0, stored: 'dbf-N' } as const }),
  ...(kind === 'date' && { date: { order: 'dmy', yearDigits: 2, century: { from: 1900, evidenceId: 'docs/spikes/practice.md' }, calendar: 'gregory' } as const }),
});
const sideChanges: SideChange[] = [
  { file: FILE, kind: 'header', note: 'number of rows and day of the last change' },
  { file: FILE, kind: 'date', column: 'DATCLI', note: "today's date, which the program fills in" },
  { file: 'CVICLI1.NTX', kind: 'index', note: 'index by customer number' },
];

export const map: FormMap = {
  formId: 'customer', programId: 'sccv', version: 1,
  startKeys: [], pathKeys: [{ press: { key: 'Enter' }, waitFor: 'Clientes' }],
  boxes: BOXES.map(rule),
  endKeys: [{ press: { text: 'S' }, waitFor: 'Os dados estao corretos' }],
  leaveKeys: [{ press: { text: 'N' }, waitFor: 'Deseja continuar' }],
  afterSaveAnswers: [],
  expectTitle: { row: 6, col: 24, text: 'Manutencao    de    Clientes' },
  screenPrint: '9a8fb33c9da3600561dd37a6c73539a181ba2113e5d7df9f8844a84cf8768792',
  maskedCells: [CODE, TODAY, QUESTIONS],
  file: FILE, keyColumn: 'CODCLI',
  openRow: { by: 'key', keys: [{ press: { key: 'Enter' }, waitFor: 'Clientes' }] },
  sideChanges,
  text: {
    input: letters, screen: letters, storage: letters, keyboard: 'us 860',
    provenLetters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,;:/-+*#%&()\'"!?@_=\u00c7\u00c3\u00d5\u00c1\u00c9\u00cd\u00d3\u00da\u00c2\u00ca\u00d4\u00c0\u00dc\u00e7\u00e3\u00f5\u00e1\u00e9\u00ed\u00f3\u00fa\u00e2\u00ea\u00f4\u00e0\u00fc',
  },
  dangerKeys: [{ label: 'Exclui', press: { text: 'E' } }],
  handFixes: 0,
};

/** The copy takes less than the program in a shop: some boxes have a fixed list here. A list of one is no question, so nobody is asked. */
export const forPractice = (form: Form): Form => ({
  ...form,
  text: { ...form.text, provenLetters: [...form.text.provenLetters].filter((c) => map.text.provenLetters.includes(c)).join('') },
  fields: form.fields.map((field) => {
    const { choices } = BOXES.find((b) => b.key === field.key) ?? {};
    if (!choices) return field;
    return { ...field, kind: 'choice', box: { ...field.box, choices }, hiddenFor: choices.length > 1 ? field.hiddenFor : ['owner', 'staff', 'guest'] };
  }),
});
export const tables: BookTable[] = [{ file: FILE, reader: 'dbf', keyColumn: 'CODCLI' }];

const fill = (pattern: string, value: string) => {
  const left = [...value];
  return [...pattern].map((slot) => ('9X'.includes(slot) ? (left.shift() ?? ' ') : slot)).join('').trimEnd();
};
const slots = (pattern: string) => [...pattern].filter((c) => '9X'.includes(c)).length;

/** One value as the old program will hold it: capitals, its own marks, a number without zeros in front. */
export function checkBox(box: OldBox, raw: string): Checked {
  let value = raw.trim().toUpperCase();
  const problems: Problem[] = [];
  const answer = (...found: Problem[]): Checked => ({ send: found.length ? null : value, shown: plain(value), problems: found });
  if (!value && box.key === 'group') value = 'N';
  if (!value && box.required) return answer({ code: 'required' });
  if (value && box.choices && !box.choices.includes(value)) return answer({ code: 'choice' });
  [...value].forEach((letter, at) => { if (!map.text.provenLetters.includes(letter)) problems.push({ code: 'letter', at, letter }); });
  if (problems.length) return answer(...problems);
  if (box.pattern) {
    const bare = value.replace(/[^\p{L}\p{N}]/gu, '');
    if (box.kind === 'number') {
      if (/\D/.test(bare)) return answer({ code: 'number' });
      if (bare.length > slots(box.pattern)) return answer({ code: 'mask' });
      value = bare.replace(/^0+(?=.)/, '') || '0';
    } else if (box.kind === 'date') {
      const day = bare && shortDay(value);
      if (bare && !day) return answer({ code: 'date' });
      value = day && fill(box.pattern, day);
    } else {
      if (bare.length > slots(box.pattern)) return answer({ code: 'mask' });
      value = fill(box.pattern, bare);
    }
  }
  if (value.length > box.at[2]) return answer({ code: 'length', bytes: value.length, limit: box.at[2] });
  return answer();
}

export type Approved = { values: Vals; problem?: undefined } | { problem: { key: string; code: Problem['code'] | 'unknown' }; values?: undefined };
/** Every box of the form, or the first one that has to be put right. */
export function approve(values: Vals): Approved {
  const strange = Object.keys(values).find((k) => !BOXES.some((b) => b.key === k));
  if (strange) return { problem: { key: strange, code: 'unknown' } };
  const out: Vals = {};
  for (const box of BOXES) {
    // In a shop the database puts the fixed values in. Here the copy does it, from the same form.
    const { send, problems } = checkBox(box, values[box.key] ?? FIXED.get(box.key) ?? '');
    if (send === null) return { problem: { key: box.key, code: problems[0]!.code } };
    out[box.key] = send;
  }
  return { values: out };
}

/** Day, month and a year of 2 or 4 digits, as the six digits the program takes. It can only hold years from 1900 to 1999. */
function shortDay(text: string) {
  const parts = text.split(/[./ -]/).filter(Boolean);
  const [d, m, y] = parts.length === 3 ? parts : [text.slice(0, 2), text.slice(2, 4), text.slice(4)];
  if (![d, m, y].every((p) => p && /^\d+$/.test(p)) || d!.length > 2 || m!.length > 2 || !/^(19)?\d\d$/.test(y!)) return '';
  const day = new Date(Date.UTC(1900 + Number(y!.slice(-2)), Number(m) - 1, Number(d)));
  if (day.getUTCMonth() !== Number(m) - 1 || day.getUTCDate() !== Number(d)) return '';
  return d!.padStart(2, '0') + m!.padStart(2, '0') + y!.slice(-2);
}

/** The keys for one approved value. The program prints the marks of a pattern itself, so they are not typed. */
export const keysFor = (box: OldBox, approved: string) => {
  if (!box.pattern || box.kind === 'number') return approved;
  return [...approved].filter((_, i) => '9X'.includes(box.pattern![i]!)).join('');
};
/** What the box must show for an approved value. */
export const shownFor = (box: OldBox, approved: string) => (box.kind === 'date' && !approved ? fill(box.pattern!, '') : approved);
/** What a box shows, with the program's own printing taken off. */
export function readBox(box: OldBox, shown: string): string {
  if (box.kind === 'number') return shown.replace(/\D/g, '').replace(/^0+(?=.)/, '');
  const text = shown.trimEnd();
  return box.kind === 'date' && text === fill(box.pattern!, '') ? '' : text;
}
/** What the file holds, in the words of the form. A date stands there as year, month, day. */
export const readColumn = (box: OldBox, stored: string) => (box.kind === 'date' && stored ? `${stored.slice(6, 8)}/${stored.slice(4, 6)}/${stored.slice(2, 4)}` : stored);
/** The bytes a value must have in the file, as text of the letter table. */
export const columnFor = (box: OldBox, approved: string) => (box.kind === 'date' && approved ? `19${approved.slice(6, 8)}${approved.slice(3, 5)}${approved.slice(0, 2)}` : approved);
/** Marks without a single letter or digit say nothing to a person. */
export const plain = (value: string) => (/[\p{L}\p{N}]/u.test(value) ? value : '');
