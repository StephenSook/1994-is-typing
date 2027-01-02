// The contract between the phone, the desk, the database, the machine and the apps.
// TypeScript and Rust (../rust) read the same example files in ../recorded.
// A change here needs a yes from both of us, and its commit starts with "CONTRACT:".
import { z } from 'zod';

/** Goes up with every change that an open page or an installed app cannot read. Nothing was released with 1 yet, so it is still 1. */
export const CONTRACT_VERSION = 1;

// ---------- small pieces ----------

/** Every side can hold this one. A whole number beyond it is refused, also as a counter, a version or a revision. */
const MOST = 2147483647;
const Int = z.number().int().min(-MOST).max(MOST);
const Count = Int.min(0);
/** A place on the old screen, or the decimals of a column: one byte on every side. */
const Byte = Count.max(255);
const TwoBytes = Count.max(65535);
/** Text of so many letters. One letter is one Unicode code point, as the database counts them. */
const letters = (min: number, max: number) => z.string().refine((s) => { const { length } = [...s]; return length >= min && length <= max; }, `${min} to ${max} letters`);
const Id = letters(1, 80);
/** The key of a field. Plain letters, so that every language finds the same two keys equal. A column of a file is no such key. */
const FieldKey = z.string().regex(/^[a-z][A-Za-z0-9_]{0,79}$/, 'a key of a field');
const Uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, 'a lower-case uuid');
/** A moment in UTC that exists, with its seconds and at most 9 decimals of them. */
const Moment = z.iso.datetime().refine((s) => /T\d\d:\d\d:\d\d(\.\d{1,9})?Z$/.test(s), 'seconds, and at most 9 decimals');
const Sha = z.string().regex(/^[0-9a-f]{64}$/, 'a sha-256 in lower-case hex');
/** The name of a file or of a folder as DOS writes it, in capitals. One name only, never a path, and no device of DOS, also not with an ending. */
const DosName = z.string().regex(/^(?!(CON|PRN|AUX|NUL|CLOCK\$|(COM|LPT)[1-9])(\.|$))[A-Z0-9_$~!#%&@^{}()'-]{1,8}(\.[A-Z0-9_$~!#%&@^{}()'-]{1,3})?$/, 'a DOS name in capitals');
const Hex = z.string().regex(/^([0-9a-f]{2})*$/, 'bytes as lower-case hex');
const Base64 = z.base64();
// z.record leaves __proto__ out and says nothing, so that name is refused before, in every map.
const plainNames = (v: unknown, ctx: z.RefinementCtx) => {
  if (typeof v === 'object' && v !== null && Object.hasOwn(v, '__proto__')) ctx.addIssue({ code: 'custom', message: '__proto__ is no name' });
};
const mapOf = <K extends z.ZodType<string, string>, V extends z.ZodType>(key: K, value: V) => z.unknown().superRefine(plainNames).pipe(z.record(key, value));
const few = (v: object) => Object.keys(v).length <= 64;
/** Values by field key. An empty box is "" and is never left out. Nothing here is trimmed or changed on the way. */
const Vals = mapOf(FieldKey, letters(0, 2000)).refine(few, 'too many fields');
export type Vals = z.infer<typeof Vals>;
/** The same by the columns of a file, or by any other name. */
const Named = mapOf(Id, letters(0, 2000)).refine(few, 'too many of them');
/** Where a program comes from. Plain signs without a space, and nothing else is looked at. */
const WebAddress = z.string().regex(/^https?:\/\/[A-Za-z0-9][!-~]*$/, 'an address that begins with http:// or https://');
const Reason = letters(0, 200);

/** dropped = it left the line before its turn, so nothing was typed. */
export const JobState = z.enum(['waiting', 'typing', 'checking', 'saved', 'refused', 'conflict', 'unsure', 'set_aside', 'undone', 'dropped']);
export type JobState = z.infer<typeof JobState>;
/** States where the line is held by this job. */
export const ACTIVE_STATES = ['typing', 'checking'] as const satisfies readonly JobState[];

export const Role = z.enum(['owner', 'staff', 'guest']);
export type Role = z.infer<typeof Role>;

export const Place = z.enum(['cloud', 'old_pc', 'practice']);
export type Place = z.infer<typeof Place>;

// ---------- letters, dates, numbers ----------

/** A letter table by name. The same number can mean different tables, so a number alone is never enough. */
export const LetterMap = z.strictObject({
  table: z.string().min(1),
  tableSha: Sha,
  proof: z.enum(['mark', 'words', 'person', 'none']),
  evidenceId: z.string().optional(),
  order: z.enum(['logical', 'visual']),
  shaped: z.boolean(),
}).refine((m) => m.proof === 'none' || !!m.evidenceId, 'a proven table names its evidence');
export type LetterMap = z.infer<typeof LetterMap>;

/** Three maps, because a program can type, show and store letters differently. Only provenLetters may be typed. */
export const TextRule = z.strictObject({
  input: LetterMap,
  screen: LetterMap,
  storage: LetterMap,
  keyboard: z.string(),
  fontSha: Sha.optional(),
  provenLetters: z.string(),
});
export type TextRule = z.infer<typeof TextRule>;

export const DateRule = z.strictObject({
  order: z.enum(['dmy', 'mdy', 'ymd']),
  yearDigits: z.union([z.literal(2), z.literal(4)]),
  century: z.strictObject({ from: Int, evidenceId: z.string() }).nullable(),
  calendar: z.enum(['gregory', 'persian', 'buddhist']),
});
export type DateRule = z.infer<typeof DateRule>;

/** stored = the exact number type in the file. An unknown type is refused, never guessed. */
export const NumberRule = z.strictObject({ decimal: z.enum(['.', ',']), places: Count.max(8), stored: z.string().min(1) });
export type NumberRule = z.infer<typeof NumberRule>;

// ---------- forms ----------

/** A mask is the box's own pattern. 9 = one digit, A = one letter, X = any one character. Everything else is printed by the program. */
export const BoxRule = z.strictObject({
  key: FieldKey,
  screen: z.string(),
  at: z.tuple([Byte, Byte, Byte.min(1)]), // row, column, length. Rows and columns count from 0
  column: z.string(),
  required: z.boolean(),
  maxBytes: TwoBytes.min(1),
  letters: z.enum(['as_typed', 'capitals']),
  date: DateRule.optional(),
  number: NumberRule.optional(),
  choices: z.array(z.string()).min(1).optional(),
  mask: z.string().optional(),
  readBack: z.enum(['same', 'trimmed', 'masked']),
});
export type BoxRule = z.infer<typeof BoxRule>;

export const Field = z.strictObject({
  key: FieldKey,
  label: z.string().min(1),
  oldLabel: z.string(),
  hint: z.string().optional(),
  kind: z.enum(['text', 'number', 'date', 'choice']),
  box: BoxRule,
  hiddenFor: z.array(Role), // never the box of the key, because every receipt names the key
  fixed: letters(1, 2000).optional(), // what the server puts into this box of every new record. Nobody is asked for it and no client sends it
});
export type Field = z.infer<typeof Field>;

export const Form = z.strictObject({
  id: Id,
  programId: Id,
  version: Int.min(1),
  name: z.string().min(1),
  oldLanguage: letters(2, MOST),
  text: TextRule,
  file: z.string().min(1), // the file that a save of this form changes
  /** The box that holds the key of a record. picked: the program finds the key of a new record, and no client sends it. No box: the program never shows it. */
  rowKey: z.strictObject({ box: FieldKey.optional(), picked: z.boolean() }),
  fields: z.array(Field).min(1),
}).superRefine((form, ctx) => {
  const key = form.rowKey.box;
  if (key === undefined ? !form.rowKey.picked : !form.fields.some((f) => f.key === key && f.fixed === undefined)) ctx.addIssue({ code: 'custom', message: 'the key has a box that somebody fills, or the program picks it', path: ['rowKey', 'box'] });
  if (form.fields.some((f) => f.key === key && f.hiddenFor.length > 0)) ctx.addIssue({ code: 'custom', message: 'the box of the key is hidden from nobody', path: ['rowKey', 'box'] });
  const keys = form.fields.map((f) => f.key);
  if (new Set(keys).size !== keys.length) ctx.addIssue({ code: 'custom', message: 'two fields have the same key', path: ['fields'] });
  form.fields.forEach((f, i) => {
    if (f.key !== f.box.key) ctx.addIssue({ code: 'custom', message: 'a field and its box need the same key', path: ['fields', i, 'box', 'key'] });
  });
});
export type Form = z.infer<typeof Form>;

export const NamedKey = z.enum([
  'Enter', 'Esc', 'Tab', 'BackTab', 'Backspace', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'Up', 'Down', 'Left', 'Right',
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'CtrlW', 'CtrlEnter', 'CtrlEnd',
]);
export type NamedKey = z.infer<typeof NamedKey>;
/** One named key, or text typed letter by letter through the program's own letter table. */
export const Key = z.union([z.strictObject({ key: NamedKey }), z.strictObject({ text: letters(1, 80) })]);
export type Key = z.infer<typeof Key>;

/** The message area starts at the first letter. Its width includes the remaining blank cells. */
const QuestionLine = z.strictObject({
  row: Count.max(49), col: Count.max(79), width: Int.min(1).max(80),
  // Use the same Unicode whitespace set as Rust, including the next-line character.
  text: z.string().regex(/^\P{White_Space}+( \P{White_Space}+)*$/u),
}).refine((l) => l.col + l.width <= 80, 'the question runs off the screen')
  .refine((l) => Array.from(l.text).length <= l.width, 'the question is wider than its area');
export type QuestionLine = z.infer<typeof QuestionLine>;

function hasCue(line: QuestionLine | undefined, cue: string | undefined) {
  return !line || (cue !== undefined && /\P{White_Space}/u.test(cue) && line.text.includes(cue));
}

/** waitFor: words that must be on the screen before the key goes in. */
export const KeyStep = z.strictObject({ press: Key, waitFor: z.string().optional(), line: QuestionLine.optional() })
  .refine((s) => hasCue(s.line, s.waitFor), 'the question must contain its waitFor cue');
export type KeyStep = z.infer<typeof KeyStep>;

const Answer = z.strictObject({ whenShown: z.string().min(1), press: z.array(Key).min(1), line: QuestionLine.optional() })
  .refine((a) => hasCue(a.line, a.whenShown), 'the question must contain its whenShown cue');

export const SideChange = z.strictObject({
  file: z.string().min(1),
  kind: z.enum(['counter', 'index', 'memo', 'date', 'header']),
  column: z.string().optional(),
  note: z.string(),
});
export type SideChange = z.infer<typeof SideChange>;

/** What the driver and the checker need to know about one form of one program. */
export const FormMap = z.strictObject({
  formId: Id,
  programId: Id,
  version: Int.min(1),
  startKeys: z.array(KeyStep),
  pathKeys: z.array(KeyStep),
  boxes: z.array(BoxRule).min(1),
  endKeys: z.array(KeyStep).min(1),
  leaveKeys: z.array(KeyStep),
  afterSaveAnswers: z.array(Answer),
  expectTitle: z.strictObject({ row: Byte, col: Byte, text: z.string().min(1) }),
  screenPrint: Sha, // of the fixed words on the screen, with boxes and clocks masked out
  maskedCells: z.array(z.tuple([Byte, Byte, Byte.min(1)])),
  file: z.string().min(1),
  keyColumn: z.string().min(1),
  openRow: z.strictObject({ by: z.enum(['key', 'column', 'last']), column: z.string().min(1).optional(), keys: z.array(KeyStep).min(1) }).refine((o) => o.by !== 'column' || !!o.column, 'which column'),
  sideChanges: z.array(SideChange),
  text: TextRule,
  dangerKeys: z.array(z.strictObject({ label: z.string(), press: Key })),
  handFixes: Count, // how many times a person corrected this map
});
export type FormMap = z.infer<typeof FormMap>;

export const FixedLayout = z.strictObject({
  recordBytes: Int.min(1),
  headerBytes: Count,
  columns: z.array(z.strictObject({ name: z.string().min(1), at: Count, len: Int.min(1), type: z.string().min(1), places: Byte.optional() })).min(1),
}).superRefine((l, ctx) => {
  l.columns.forEach((c, i) => {
    if (c.at + c.len > l.recordBytes) ctx.addIssue({ code: 'custom', message: 'a column runs past the end of its record', path: ['columns', i] });
  });
});
export type FixedLayout = z.infer<typeof FixedLayout>;

export const BookTable = z.strictObject({
  file: z.string().min(1),
  reader: z.enum(['dbf', 'fixed']),
  keyColumn: z.string().min(1),
  layout: FixedLayout.optional(),
}).superRefine((t, ctx) => {
  if (t.reader === 'fixed' && !t.layout) ctx.addIssue({ code: 'custom', message: 'a fixed-size table needs its layout', path: ['layout'] });
});
export type BookTable = z.infer<typeof BookTable>;

/** programs/<id>/manifest.json */
export const ProgramManifest = z.strictObject({
  id: Id,
  version: Int.min(1),
  name: z.string().min(1),
  maker: z.string().min(1),
  year: Int.min(1975).max(2015).nullable(),
  yearProof: z.string(), // where in the program's own files the year stands
  country: letters(2, 2),
  language: letters(2, MOST),
  licence: z.string().min(1),
  source: WebAddress,
  mayShare: z.boolean(),
  mayHost: z.boolean(),
  mayFilm: z.boolean(),
  start: z.strictObject({
    command: z.string().min(1),
    dosCountry: TwoBytes,
    keyboard: z.string(),
    machine: z.string(),
    conf: Named,
  }),
  typing: z.enum(['scan_code', 'zero_scan_code', 'space_scan_code', 'screen_keys']),
  fixedFiles: mapOf(Id, Sha),
  bookFiles: z.array(z.string()).min(1),
  bookFolders: z.array(DosName), // the folders that the program makes by itself, one level deep. The machine refuses every other one
  tables: z.array(BookTable).min(1),
  originalSha: Sha, // of the untouched download
  cleanBookSha: Sha, // of the starting book with our invented records
}).superRefine((m, ctx) => {
  const wrong = (message: string) => ctx.addIssue({ code: 'custom', message, path: ['bookFolders'] });
  if (new Set(m.bookFolders).size !== m.bookFolders.length) wrong('the same folder twice');
  // For DOS a and A are one letter in a name.
  const files = [...m.bookFiles, ...Object.keys(m.fixedFiles)].map((f) => f.replace(/[a-z]/g, (c) => c.toUpperCase()));
  if (m.bookFolders.some((f) => files.includes(f))) wrong('a folder has the name of a file');
});
export type ProgramManifest = z.infer<typeof ProgramManifest>;

// ---------- jobs ----------

type Issue = { message: string; path: (string | number)[] };

const ask = { id: Uuid, deviceId: Uuid, shopId: Uuid, placeVersion: Int.min(1) };
const EditsRow = z.strictObject({ key: z.string().min(1), rowVersion: Int.min(1), seenHash: Sha });
const Draft = z.strictObject({ id: Uuid, version: Int.min(1) });

const jobBodies = <P extends z.ZodLiteral<Place>>(place: P) =>
  z.discriminatedUnion('kind', [
    z.strictObject({ ...ask, place, kind: z.literal('add'), formId: Id, formVersion: Int.min(1), values: Vals, draft: Draft.optional() }),
    z.strictObject({ ...ask, place, kind: z.literal('edit'), formId: Id, formVersion: Int.min(1), values: Vals.refine((v) => Object.keys(v).length > 0, 'an edit holds at least one box'), draft: Draft.optional(), editsRow: EditsRow }),
    z.strictObject({ ...ask, place, kind: z.literal('desk'), sessionId: Id }),
    z.strictObject({ ...ask, place, kind: z.literal('undo'), targetJobId: Uuid, expectedHead: Count, previewId: Uuid }),
    z.strictObject({ ...ask, place, kind: z.literal('restore'), targetRev: Count, expectedHead: Count }),
    z.strictObject({ ...ask, place, kind: z.literal('import'), uploadSha: Sha, expectedHead: Count }),
  ]);

/** Every job of a shop in the cloud. Of these add_job() takes an add or an edit, and the database makes the others itself. */
export const CloudJob = jobBodies(z.literal('cloud'));
export type CloudJob = z.infer<typeof CloudJob>;
/** Never leaves the browser. */
export const PracticeJob = jobBodies(z.literal('practice'));
export type PracticeJob = z.infer<typeof PracticeJob>;
/** Typed on a real old computer by a phone. Never sent to AWS. */
export const OldPcJob = jobBodies(z.literal('old_pc'));
export type OldPcJob = z.infer<typeof OldPcJob>;
export const JobKind = z.enum(['add', 'edit', 'desk', 'undo', 'restore', 'import']);
export type JobKind = z.infer<typeof JobKind>;

/**
 * Does this request hold the boxes that it has to hold? The form is the one that the request names, and the role is the one of the person who asks.
 * This looks only at which boxes are there. What may stand in them is point 14 of DATABASE.md. An empty list means that it is good.
 */
export function requestProblems(job: CloudJob | PracticeJob | OldPcJob, form: Pick<Form, 'id' | 'version' | 'fields' | 'rowKey'>, role: Role): Issue[] {
  if (job.kind !== 'add' && job.kind !== 'edit') return [{ message: 'only an add or an edit fills a form', path: ['kind'] }];
  const out: Issue[] = [];
  const isAdd = job.kind === 'add';
  if (job.formId !== form.id || job.formVersion !== form.version) out.push({ message: 'the request names another form', path: ['formId'] });
  /** Why this person may not send the box. Undefined when they may. */
  const why = (f: Field) => {
    if (f.key === form.rowKey.box && (!isAdd || form.rowKey.picked)) return isAdd ? 'the program picks the key' : 'an edit never holds the key';
    if (f.fixed !== undefined) return 'the database fills this box';
    return f.hiddenFor.includes(role) ? 'this person may not see the box' : undefined;
  };
  for (const key of Object.keys(job.values)) {
    const field = form.fields.find((f) => f.key === key);
    const message = field ? why(field) : 'the form has no such box';
    if (message) out.push({ message, path: ['values', key] });
  }
  if (isAdd) for (const f of form.fields) if (!why(f) && !Object.hasOwn(job.values, f.key)) out.push({ message: 'a box is missing', path: ['values', f.key] });
  return out;
}

// ---------- receipts ----------

const seen = { jobId: Uuid, shopId: Uuid, place: Place, rev: Int.min(1), parentRev: Count, sha: Sha, ms: Count, otherFilesChanged: z.array(z.string()) };
const typed = {
  file: z.string().min(1),
  changedRowKey: z.string().min(1),
  fileRowKey: z.string().min(1),
  screenRowKey: z.string().min(1),
  asked: Vals, // as the file must hold it: capitals, pattern and letters already applied and approved
  screenReadback: Vals, // what the reopened screen showed, with the box's readBack rule taken off. A field of notSeenOnScreen is not here
  found: Vals, // what the file holds, without the spaces that fill the column
  askedBytes: mapOf(FieldKey, Hex),
  foundBytes: mapOf(FieldKey, Hex),
  notSeenOnScreen: z.array(z.string()), // fields that the old screen could not show
  reopenedSame: z.literal(true),
  rowsBefore: Count,
  rowsAfter: Count,
};

type TypedPart = {
  kind: 'add' | 'edit'; changedRowKey: string; fileRowKey: string; screenRowKey: string; rowsBefore: number; rowsAfter: number;
  asked: Vals; screenReadback: Vals; found: Vals; askedBytes: Vals; foundBytes: Vals; notSeenOnScreen: string[];
};
/** The rules a typed receipt must meet. Used by the schema below and by the tests of the database function. */
export function receiptProblems(r: TypedPart): Issue[] {
  const out: Issue[] = [];
  if (r.changedRowKey !== r.fileRowKey || r.fileRowKey !== r.screenRowKey) out.push({ message: 'the three row keys are not the same row', path: ['fileRowKey'] });
  const keys = Object.keys(r.asked);
  if (keys.length === 0) out.push({ message: 'nothing was asked', path: ['asked'] });
  for (const part of ['screenReadback', 'found', 'askedBytes', 'foundBytes'] as const) {
    const have = Object.keys(r[part]);
    for (const k of keys) {
      const unseen = part === 'screenReadback' && r.notSeenOnScreen.includes(k);
      if (Object.hasOwn(r[part], k) === unseen) out.push({ message: unseen ? 'the screen could not show it, so it has no value' : 'a field is missing', path: [part, k] });
    }
    for (const k of have) if (!Object.hasOwn(r.asked, k)) out.push({ message: 'a field nobody asked for', path: [part, k] });
  }
  for (const k of r.notSeenOnScreen) if (!Object.hasOwn(r.asked, k)) out.push({ message: 'a field nobody asked for', path: ['notSeenOnScreen'] });
  for (const k of keys) {
    if (Object.hasOwn(r.screenReadback, k) && r.screenReadback[k] !== r.asked[k]) out.push({ message: 'the screen shows something else', path: ['screenReadback', k] });
    if (r.asked[k] !== '' && r.askedBytes[k] === '') out.push({ message: 'a value without its bytes', path: ['askedBytes', k] });
    if (Object.hasOwn(r.found, k) && r.found[k] !== r.asked[k]) out.push({ message: 'the file holds something else', path: ['found', k] });
    if (Object.hasOwn(r.foundBytes, k) && r.foundBytes[k] !== r.askedBytes[k]) out.push({ message: 'the bytes are not the same', path: ['foundBytes', k] });
  }
  const more = r.kind === 'add' ? 1 : 0;
  if (r.rowsAfter !== r.rowsBefore + more) out.push({ message: `expected ${r.rowsBefore + more} rows after`, path: ['rowsAfter'] });
  return out;
}

const AddReceipt = z.strictObject({ ...seen, ...typed, kind: z.literal('add'), oldRowsSame: z.literal(true) });
const EditReceipt = z.strictObject({ ...seen, ...typed, kind: z.literal('edit'), otherRowsSame: z.literal(true) });

export const Receipt = z.discriminatedUnion('kind', [
  AddReceipt,
  EditReceipt,
  z.strictObject({ ...seen, kind: z.literal('undo'), goneRowKey: z.string().min(1), laterJobsSame: z.literal(true) }),
  z.strictObject({ ...seen, kind: z.literal('restore'), sameAsRev: Count }),
  z.strictObject({ ...seen, kind: z.literal('desk'), changedRowKeys: z.array(z.string()) }),
  z.strictObject({ ...seen, kind: z.literal('import'), changedRowKeys: z.array(z.string()), newPlaceVersion: Int.min(2) }),
]).superRefine((r, ctx) => {
  if (r.rev <= r.parentRev) ctx.addIssue({ code: 'custom', message: 'a revision comes after its parent', path: ['rev'] });
  if (r.kind === 'add' || r.kind === 'edit') for (const p of receiptProblems(r)) ctx.addIssue({ code: 'custom', ...p });
});
export type Receipt = z.infer<typeof Receipt>;

const { rev: _rev, shopId: _shopId, ...draftSeen } = seen;
/** From the runner. It has no revision, because the database gives it. */
export const ReceiptDraft = z.discriminatedUnion('kind', [
  z.strictObject({ ...draftSeen, ...typed, kind: z.literal('add'), oldRowsSame: z.literal(true) }),
  z.strictObject({ ...draftSeen, ...typed, kind: z.literal('edit'), otherRowsSame: z.literal(true) }),
  z.strictObject({ ...draftSeen, kind: z.literal('undo'), goneRowKey: z.string().min(1), laterJobsSame: z.literal(true) }),
  z.strictObject({ ...draftSeen, kind: z.literal('restore'), sameAsRev: Count }),
  z.strictObject({ ...draftSeen, kind: z.literal('desk'), changedRowKeys: z.array(z.string()) }),
  z.strictObject({ ...draftSeen, kind: z.literal('import'), changedRowKeys: z.array(z.string()), newPlaceVersion: Int.min(2) }),
]).superRefine((r, ctx) => {
  if (r.kind === 'add' || r.kind === 'edit') for (const p of receiptProblems(r)) ctx.addIssue({ code: 'custom', ...p });
});
export type ReceiptDraft = z.infer<typeof ReceiptDraft>;

/**
 * What a visitor may see. Never used as proof. place says where it was typed: a practice receipt is never called saved.
 * An add and an edit name the record that changed, and its file. An undo names the entry it took back, the record that is gone and its file.
 * A restore names the revision that the book is equal to now. Only the camera in front of a shop's own old computer sees neither key nor file nor the number of rows.
 * docs/plan/CONTRACT.md, "What an entry has to show".
 */
export const ReceiptView = z.strictObject({
  jobId: Uuid,
  place: Place,
  kind: JobKind,
  rev: Int.min(1),
  device: letters(0, 80),
  file: z.string().min(1).optional(),
  changedRowKey: z.string().min(1).optional(),
  targetJobId: Uuid.optional(),
  goneRowKey: z.string().min(1).optional(),
  laterJobsSame: z.literal(true).optional(),
  sameAsRev: Count.optional(),
  rowsBefore: Count.optional(),
  rowsAfter: Count.optional(),
  ms: Count,
  fields: z.array(z.strictObject({ key: FieldKey, asked: z.string().optional(), shown: z.string().optional(), found: z.string().optional(), notSeenOnScreen: z.boolean().optional() })),
  restricted: z.literal(true).optional(), // an edit that changed a box which this person may not see. Otherwise it is left out
  hidden: z.array(FieldKey), // the boxes of this entry that this person may not see. Nobody has to guess why a box is missing
  // The old program lists a name only once, and it lists sameAs. A note and no proof: it never makes an entry Saved and never takes that away.
  notInIndex: z.array(z.strictObject({ file: z.string().min(1), key: z.string().min(1), index: z.string().min(1), sameAs: z.string().min(1) })).min(1).max(20).optional(),
  notInIndexMore: Int.min(1).optional(), // how many more this person may know of
}).superRefine((r, ctx) => {
  const wrong = (message: string, path: string) => ctx.addIssue({ code: 'custom', message, path: [path] });
  const typed = r.kind === 'add' || r.kind === 'edit';
  const whole = typed && r.place !== 'old_pc';
  if (whole && r.changedRowKey === undefined) wrong('it names the record that changed', 'changedRowKey');
  if (!typed && r.changedRowKey !== undefined) wrong('only an add or an edit changes one record', 'changedRowKey');
  if (r.file === undefined && (r.kind === 'undo' || whole)) wrong('it names the file', 'file');
  if (whole && (r.rowsBefore === undefined || r.rowsAfter !== r.rowsBefore + (r.kind === 'add' ? 1 : 0))) wrong('an add makes one row more, and an edit none', 'rowsAfter');
  if (whole && !r.fields.length && !r.restricted) wrong('it shows a box of the entry', 'fields');
  if (whole && r.kind === 'edit' && r.hidden.length > 0 && !r.restricted) wrong('a change of a hidden box says that a part is hidden', 'restricted');
  if (r.fields.some((f) => f.notSeenOnScreen && f.shown !== undefined)) wrong('the screen could not show it, so it has no value', 'fields');
  if ((r.sameAsRev !== undefined) !== (r.kind === 'restore')) wrong('a restore, and nothing else, names the revision that it is equal to', 'sameAsRev');
  if (r.sameAsRev !== undefined && r.sameAsRev >= r.rev) wrong('a restore is equal to an older revision', 'sameAsRev');
  if (new Set([...r.hidden, ...r.fields.map((f) => f.key)]).size !== r.hidden.length + r.fields.length) wrong('a box is there once, or hidden once', 'hidden');
  if (r.restricted && r.kind !== 'edit') wrong('only an edit can change a part that this person cannot see', 'restricted');
  const notes = r.notInIndex ?? [];
  if (notes.length > 0 && r.kind === 'restore') wrong('a restore has no note about an index', 'notInIndex');
  if (notes.some((n) => n.key === n.sameAs || (r.kind === 'undo' && n.key === r.goneRowKey))) wrong('the note names two records, and the first is in the book', 'notInIndex');
  if (r.notInIndexMore !== undefined && notes.length !== 20) wrong('more only after a full list', 'notInIndexMore');
  if (new Set(notes.map((n) => JSON.stringify([n.file, n.key, n.index]))).size !== notes.length) wrong('one note for a record and an index', 'notInIndex');
  const undo = [r.targetJobId, r.goneRowKey, r.laterJobsSame];
  if (r.kind !== 'undo') {
    if (undo.some((v) => v !== undefined)) wrong('only an undo takes something back', 'targetJobId');
  } else {
    if (undo.includes(undefined)) wrong('an undo names the entry, the record that is gone, and that the later ones are the same', 'targetJobId');
    if (r.fields.length > 0 || r.hidden.length > 0) wrong('an undo shows no box and names none', 'fields');
    if (r.rowsBefore === undefined || r.rowsAfter !== r.rowsBefore - 1) wrong('an undo leaves one row less', 'rowsAfter');
  }
});
export type ReceiptView = z.infer<typeof ReceiptView>;

/** One record as it stands in the head book. rev = the revision that last changed it. */
export const RecordRow = z.strictObject({ rev: Count, formId: Id, key: z.string().min(1), rowVersion: Int.min(1), hash: Sha, values: Vals, copy: Sha });
export type RecordRow = z.infer<typeof RecordRow>;

// ---------- the socket ----------

const wire = { shopId: Uuid, fence: Int.min(1), seq: Int.min(1) };
const Power = z.enum(['on', 'stop_asked', 'stopped', 'starting']);
export type Power = z.infer<typeof Power>;
const Cursor = z.tuple([Count.max(49), Count.max(79)]); // row, column, both from 0
export const Rows = z.union([z.literal(25), z.literal(43), z.literal(50)]);
export type Rows = z.infer<typeof Rows>;

/** Nothing is decided yet. Such an entry carries no receipt and no value, so a picture has room for all of them. */
const OPEN = new Set<JobState>(['waiting', 'typing', 'checking']);
type JobPart = { id: string; kind: JobKind; state: JobState; queuePosition?: number; reason?: string; receipt?: ReceiptView; receiptTooLarge?: true; targetJobId?: string };
/** Instead of a receipt that does not fit into a message. Nobody can tell from it what is in the file, so no client says Saved or Undone over it. */
const TooLarge = z.literal(true).optional();

/** The one list of what a job carries in each state, for a picture, an answer and a message. Only an answer proves, so only there saved needs its receipt. docs/plan/CONTRACT.md, "What a state carries". */
function jobRules(j: JobPart, ctx: z.RefinementCtx) {
  const wrong = (message: string, path: keyof JobPart) => ctx.addIssue({ code: 'custom', message, path: [path] });
  const open = OPEN.has(j.state);
  if ((j.state === 'waiting') !== (j.queuePosition !== undefined)) wrong('a waiting job, and no other one, has its place in line', 'queuePosition');
  if (j.state === 'saved' && j.reason !== undefined) wrong('nothing went wrong, so there is no reason', 'reason');
  if (open && j.receipt) wrong('an open job has no receipt', 'receipt');
  if (j.receiptTooLarge && (open || j.receipt)) wrong('it has its receipt, or the receipt was too large', 'receiptTooLarge');
  if (j.receipt && (j.receipt.jobId !== j.id || j.receipt.kind !== j.kind)) wrong('receipt belongs to another job or kind', 'receipt');
  if (j.targetJobId !== undefined && (j.kind !== 'undo' || (j.receipt && j.receipt.targetJobId !== j.targetJobId))) wrong('only an undo has a target, and it has one', 'targetJobId');
}

export const JobInSnapshot = z.strictObject({
  id: Uuid,
  kind: JobKind,
  state: JobState,
  stateVersion: Int.min(1),
  queuePosition: Count.optional(), // 0 = next
  reason: Reason.optional(),
  receipt: ReceiptView.optional(),
  receiptTooLarge: TooLarge,
  targetJobId: Uuid.optional(), // the entry that an undo takes back, also where the receipt is not there
}).superRefine(jobRules);
export type JobInSnapshot = z.infer<typeof JobInSnapshot>;

/**
 * How every database function gives back a job: with its shop, with the draft it was made from, and with the rights of the person who asks.
 * rightsVersion goes up when what this person may see or do changes. Then no value that was read before is kept. The highest stateVersion, the state and a
 * contradiction between two words about it stay. An answer about another shop is refused. When two phones send one draft, both get the one job that was accepted, so its id can be the other phone's.
 */
export const JobAnswer = z.strictObject({ ...JobInSnapshot.shape, shopId: Uuid, rightsVersion: Int.min(1), draftId: Uuid.optional() }).superRefine(jobRules).superRefine((j, ctx) => {
  if (j.state === 'saved' && !j.receipt && !j.receiptTooLarge) ctx.addIssue({ code: 'custom', message: 'saved needs its receipt', path: ['receipt'] });
});
export type JobAnswer = z.infer<typeof JobAnswer>;

const JobEvent = z.strictObject({ ...wire, t: z.literal('job'), ...JobInSnapshot.shape, headRev: Count }).superRefine(jobRules);

const FullScreen = z.strictObject({ ...wire, t: z.literal('screen'), full: z.literal(true), frame: Int.min(1), rows: Rows, cols: z.literal(80), cells: Base64, colours: Base64, cursor: Cursor, table: z.string().min(1) });
const PartScreen = z.strictObject({ ...wire, t: z.literal('screen'), full: z.literal(false), frame: Int.min(1), baseFrame: Int.min(1), changed: z.array(z.strictObject({ row: Count.max(49), cells: Base64, colours: Base64 })), cursor: Cursor });

/**
 * Everything the machine tells a page. seq counts per connection. A gap asks for a new snapshot. An older fence is ignored.
 * After every snapshot the machine sends one full screen, one keyboard event, and the box events of the running job so far.
 * screen and bytes go only to a page whose Door says it sees everything.
 */
export const LiveEvent = z.union([
  z.strictObject({ ...wire, t: z.literal('snapshot'), headRev: Count, eventNo: Count, rightsVersion: Int.min(1), power: Power, paused: z.boolean(), jobs: z.array(JobInSnapshot) }),
  FullScreen,
  PartScreen,
  z.strictObject({ ...wire, t: z.literal('box'), jobId: Uuid, key: FieldKey, phase: z.enum(['started', 'matched', 'changed', 'failed']) }),
  JobEvent,
  z.strictObject({ ...wire, t: z.literal('record'), op: z.literal('upsert'), rev: Int.min(1), formId: Id, key: z.string(), rowVersion: Int.min(1), hash: Sha, values: Vals }),
  z.strictObject({ ...wire, t: z.literal('record'), op: z.literal('delete'), rev: Int.min(1), formId: Id, key: z.string(), rowVersion: Int.min(1) }),
  // The record changed and does not fit into a message, so what a page knew of it is old.
  z.strictObject({ ...wire, t: z.literal('record'), op: z.literal('too_large'), rev: Int.min(1), formId: Id, key: z.string(), rowVersion: Int.min(1) }),
  // Not even the key fits. So every record of this form that a page knew is old.
  z.strictObject({ ...wire, t: z.literal('record'), op: z.literal('too_large'), rev: Int.min(1), formId: Id }),
  z.strictObject({ ...wire, t: z.literal('bytes'), file: z.string().min(1), at: Count, hex: Hex }),
  z.strictObject({ ...wire, t: z.literal('power'), state: Power }),
  z.strictObject({ ...wire, t: z.literal('keyboard'), holder: z.literal('driver'), mine: z.literal(false) }),
  z.strictObject({ ...wire, t: z.literal('keyboard'), holder: z.literal('person'), mine: z.literal(false), until: Moment }),
  z.strictObject({ ...wire, t: z.literal('keyboard'), holder: z.literal('person'), mine: z.literal(true), jobId: Uuid, lease: Int.min(1), until: Moment }),
  z.strictObject({ ...wire, t: z.literal('line'), paused: z.boolean(), reason: Reason.optional() }),
  z.strictObject({ ...wire, t: z.literal('here') }), // the answer to a page's `here`
]).superRefine((e, ctx) => {
  if (e.t === 'snapshot') {
    const open = e.jobs.filter((j) => OPEN.has(j.state)).length;
    if (open > 61 || e.jobs.length - open > 50) ctx.addIssue({ code: 'custom', message: 'at most 61 open jobs and 50 settled ones', path: ['jobs'] });
  }
  const receipts = e.t === 'snapshot' ? e.jobs.map((j) => j.receipt) : e.t === 'job' ? [e.receipt] : [];
  if ('headRev' in e) for (const r of receipts) if (r && r.rev > e.headRev) ctx.addIssue({ code: 'custom', message: 'a receipt from after the head', path: ['headRev'] });
  if (e.t !== 'screen') return;
  // one letter and one colour byte for each cell
  const bytes = (b64: string) => (b64.length / 4) * 3 - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
  const want = e.full ? e.rows * 80 : 80;
  const parts = e.full ? [e] : e.changed;
  parts.forEach((p, i) => {
    if (bytes(p.cells) !== want || bytes(p.colours) !== want) ctx.addIssue({ code: 'custom', message: `expected ${want} cells and ${want} colours`, path: e.full ? ['cells'] : ['changed', i, 'cells'] });
  });
  if (!e.full && e.frame <= e.baseFrame) ctx.addIssue({ code: 'custom', message: 'a frame comes after the one it builds on', path: ['frame'] });
});
export type LiveEvent = z.infer<typeof LiveEvent>;

export const ClientMessage = z.discriminatedUnion('t', [
  z.strictObject({ t: z.literal('look') }), // a job is waiting, or the keyboard was asked for in the database
  z.strictObject({ t: z.literal('need_snapshot') }), // after a gap in seq
  z.strictObject({ t: z.literal('need_full_screen') }),
  z.strictObject({ t: z.literal('give_keyboard'), jobId: Uuid, lease: Int.min(1) }),
  z.strictObject({ t: z.literal('press'), jobId: Uuid, lease: Int.min(1), n: Int.min(1), press: Key }), // n counts the presses of this lease, so a repeated message types once
  z.strictObject({ t: z.literal('learn'), programId: Id }),
  z.strictObject({ t: z.literal('here') }), // every 10 s while the page is on the screen. AWS cuts a silent socket after 60 s
]);
export type ClientMessage = z.infer<typeof ClientMessage>;

// ---------- the Gatekeeper ----------

export const DoorRequest = z.strictObject({ contract: Int.min(1), shopId: Uuid, guestCredential: letters(20, 200).optional() });
export type DoorRequest = z.infer<typeof DoorRequest>;
/** 200 aws or old_pc, 202 starting or wait, 426 old_app, 503 practice. 410 a shop that ended, and the same for one that is not yours or not there. */
export const DoorAnswer = z.discriminatedUnion('source', [
  z.strictObject({ source: z.literal('aws'), url: z.string().regex(/^wss:\/\/[A-Za-z0-9][!-~]*$/, 'an address that begins with wss://'), token: z.string().min(1), port: z.literal(8080), sees: z.enum(['everything', 'no_screen']), endsAt: Moment }),
  z.strictObject({ source: z.literal('starting'), waitingFor: z.enum(['database', 'machine']), retryAfterSeconds: Int.min(1) }),
  z.strictObject({ source: z.literal('wait'), retryAfterSeconds: Int.min(1) }), // a real shop: its jobs stay in line
  z.strictObject({ source: z.literal('practice'), reason: z.enum(['full', 'off']) }), // guests only
  z.strictObject({ source: z.literal('old_pc') }), // this shop types on its own old computer
  z.strictObject({ source: z.literal('old_app') }), // the page or app is too old: ask the person to update
]);
export type DoorAnswer = z.infer<typeof DoorAnswer>;
export type Door = Extract<DoorAnswer, { source: 'aws' }>;

/** Goes to the Gatekeeper, not to the machine it kills. */
export const CutRequest = z.strictObject({ shopId: Uuid, when: z.enum(['now', 'typing', 'after_save_key', 'before_copy']), jobId: Uuid.optional(), guestCredential: letters(20, 200).optional() });
export type CutRequest = z.infer<typeof CutRequest>;
export const CutAnswer = z.strictObject({ cutId: Uuid });
export type CutAnswer = z.infer<typeof CutAnswer>;
export const CutStatus = z.strictObject({ cutId: Uuid, state: z.enum(['asked', 'stopped', 'starting', 'ready', 'failed']) });
export type CutStatus = z.infer<typeof CutStatus>;
export const WakeRequest = z.strictObject({ shopId: Uuid, jobId: Uuid.optional(), guestCredential: letters(20, 200).optional() });
export type WakeRequest = z.infer<typeof WakeRequest>;
export const WakeAnswer = z.strictObject({ state: z.enum(['on', 'starting', 'wait', 'off']) });
export type WakeAnswer = z.infer<typeof WakeAnswer>;

export const GuestShop = z.strictObject({ shopId: Uuid, guestCredential: letters(20, 200), endsAt: Moment });
export type GuestShop = z.infer<typeof GuestShop>;

// ---------- readers and driver ----------

/** What the file readers say about two books. The checker stores it. */
const RowChange = z.strictObject({ file: z.string(), rowNumber: Int.min(1), key: z.string(), before: Named.nullable(), after: Named.nullable(), beforeBytes: mapOf(Id, Hex).nullable(), afterBytes: mapOf(Id, Hex).nullable() });
export const Diff = z.strictObject({
  added: z.array(RowChange),
  changed: z.array(RowChange),
  deleted: z.array(RowChange),
  side: z.array(z.strictObject({ file: z.string(), kind: SideChange.shape.kind, column: z.string().optional(), at: Count, len: Count })),
  refused: z.array(z.strictObject({ file: z.string(), why: z.string() })), // anything the map does not allow
  rowsBefore: Count,
  rowsAfter: Count,
});
export type Diff = z.infer<typeof Diff>;
/** The one record that an undo takes out again, as the person knows it: by the keys of the form, without the boxes that this role may not see. */
const Gone = z.strictObject({ file: z.string().min(1), rowNumber: Int.min(1), key: z.string().min(1), before: Vals, after: z.null(), beforeBytes: z.null(), afterBytes: z.null() });
/** What an undo would do, made on a trial copy. The person says yes to exactly this: the record that goes, out of the book of expectedHead. */
export const UndoPreview = z.strictObject({ previewId: Uuid, targetJobId: Uuid, expectedHead: Int.min(1), gone: z.array(Gone).length(1, 'exactly one record goes'), laterJobs: Count, endsAt: Moment });
export type UndoPreview = z.infer<typeof UndoPreview>;
/** What preview_undo answers. Null and pending say the same: a machine makes the preview now, so ask again. */
export const PreviewAnswer = z.union([z.null(), z.strictObject({ state: z.literal('pending') }), UndoPreview]);
export type PreviewAnswer = z.infer<typeof PreviewAnswer>;

// Function arguments, before adding the caller's credential. Every function takes the shop, and every client of ours always sends it.
// A call without it is still good for somebody with one shop. Somebody with more gets which_shop.
// Only open_guest_shop and the joining of a shop have none, because there is no shop yet.
const shop = { shop_id: Uuid.optional() };
const wish = { ...shop, request_id: Uuid };
export const AddJob = z.strictObject({ ...shop, job: CloudJob }).refine((a) => a.shop_id === undefined || a.job.shopId === a.shop_id, { message: 'the job of another shop', path: ['job', 'shopId'] })
  .refine((a) => a.job.kind === 'add' || a.job.kind === 'edit', { message: 'add_job takes an add or an edit. Every other kind has its own function', path: ['job', 'kind'] });
export const ReadJob = z.strictObject({ ...shop, job_id: Uuid });
export const FindRecords = z.strictObject({ ...shop, form_id: Id, query: letters(0, 2000) });
export const KeepMine = z.strictObject({ ...wish, job_id: Uuid, row_version: Int.min(1), seen_hash: Sha });
export const TakeKeyboard = z.strictObject(wish);
export const PreviewUndo = z.strictObject({ ...shop, target_job_id: Uuid, expected_head: Count });
export const RequestUndo = z.strictObject({ ...wish, preview_id: Uuid });
export const RestoreCopy = z.strictObject({ ...wish, rev: Count, expected_head: Count });
export const PauseLine = z.strictObject({ ...shop, reason: Reason });
export const ResumeLine = z.strictObject(shop);
export type AddJob = z.infer<typeof AddJob>;
export type ReadJob = z.infer<typeof ReadJob>;
export type FindRecords = z.infer<typeof FindRecords>;
export type KeepMine = z.infer<typeof KeepMine>;
export type TakeKeyboard = z.infer<typeof TakeKeyboard>;
export type PreviewUndo = z.infer<typeof PreviewUndo>;
export type RequestUndo = z.infer<typeof RequestUndo>;
export type RestoreCopy = z.infer<typeof RestoreCopy>;
export type PauseLine = z.infer<typeof PauseLine>;
export type ResumeLine = z.infer<typeof ResumeLine>;

export const ScreenError = z.discriminatedUnion('code', [
  z.strictObject({ code: z.literal('odd_size'), rows: Count, cols: Count }),
  z.strictObject({ code: z.literal('unknown_mode'), mode: Count }),
  z.strictObject({ code: z.literal('too_short'), want: Count, got: Count }),
  z.strictObject({ code: z.literal('unknown_letter'), row: Byte, col: Byte, byte: Byte }),
]);
export type ScreenError = z.infer<typeof ScreenError>;

export const FileError = z.strictObject({ code: z.enum(['missing', 'cut_short', 'bad_header', 'unknown_type', 'unknown_letter', 'no_layout']), file: z.string(), at: Count.optional(), detail: z.string() });
export type FileError = z.infer<typeof FileError>;
export const BadByte = z.strictObject({ at: Count, byte: Byte });
export type BadByte = z.infer<typeof BadByte>;
export const BadLetter = z.strictObject({ at: Count, letter: z.string().min(1), why: z.enum(['not_in_table', 'not_proven', 'two_tables_disagree']) });
export type BadLetter = z.infer<typeof BadLetter>;

export const Mode = z.enum(['cloud', 'practice', 'old_pc']);
export type Mode = z.infer<typeof Mode>;
/** Where the driver is in one job. */
export const Phase = z.strictObject({ step: z.enum(['start', 'path', 'form', 'fill', 'review', 'save', 'answer', 'leave', 'file', 'reopen', 'compare', 'done']), at: Count, tries: Count });
export type Phase = z.infer<typeof Phase>;
export const ScreenEvidence = z.strictObject({ title: z.string(), boxes: z.array(z.strictObject({ key: FieldKey, shown: z.string(), bytes: Hex, hidden: z.boolean() })), raw: z.array(z.string()) });
export type ScreenEvidence = z.infer<typeof ScreenEvidence>;

// ---------- from the wire ----------

const MOST_BYTES = 1048576;
const TEXTS = /"[^"\\]*(?:\\.[^"\\]*)*"/g;
/** A point or an exponent after a digit, or a minus before a zero. Outside of its texts good JSON has these only in a number that is not written with digits only. */
const ODD_NUMBER = /\d[.eE]|-0/;
const HALF = /\p{Surrogate}/u;
/**
 * The one way from text to a value, the same as `contract::read` in Rust. It throws on a message that is too large, on a number that is not written
 * with digits only, on half of a letter and on the name __proto__. It looks at the text itself, because not every platform shows how a number was written.
 */
export const fromText = (text: string): unknown => {
  if (new TextEncoder().encode(text).length > MOST_BYTES) throw new SyntaxError('the message is too large');
  const all: unknown = JSON.parse(text, (key, value: unknown) => {
    if (key === '__proto__' || HALF.test(key) || (typeof value === 'string' && HALF.test(value))) throw new SyntaxError(`not in the contract: ${key}`);
    return value;
  });
  if (ODD_NUMBER.test(text.replace(TEXTS, ''))) throw new SyntaxError('a number with more than digits');
  return all;
};

/** Every schema by name. The tests and the Rust side walk this list, so nothing can be left out. */
export const SCHEMAS = {
  LetterMap, TextRule, DateRule, NumberRule, BoxRule, Field, Form, Key, KeyStep, SideChange, FormMap, FixedLayout, BookTable, ProgramManifest,
  CloudJob, PracticeJob, OldPcJob, Receipt, ReceiptDraft, ReceiptView, JobAnswer, RecordRow, LiveEvent, ClientMessage, DoorRequest, DoorAnswer,
  CutRequest, CutAnswer, CutStatus, WakeRequest, WakeAnswer, GuestShop, Diff, UndoPreview, PreviewAnswer,
  AddJob, ReadJob, FindRecords, KeepMine, TakeKeyboard, PreviewUndo, RequestUndo, RestoreCopy, PauseLine, ResumeLine, ScreenError, FileError, BadByte, BadLetter, Phase, ScreenEvidence,
} as const;
export type SchemaName = keyof typeof SCHEMAS;
