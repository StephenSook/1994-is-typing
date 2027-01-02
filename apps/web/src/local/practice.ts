// The practice copy. It runs the real program in this browser and gives the page the same messages as the cloud.
// One entry: type it, let the program close its files, take them out, open them again in a second old computer,
// read the record there, check both books, and only then keep the book and its receipt in one step.
// Every old computer is looked at once more before it goes, every file of it. What our entry does not explain is kept as it was found,
// nothing is saved and nothing is typed, until a person takes the book as it was found or the last good one.
// Everything that changes the book, the line or the computer on the desk is one step, and the steps go strictly one after the other. Only the
// plug is pulled at once; what follows from that waits for its turn.
import type { JobInSnapshot, LiveEvent, Power, PracticeJob, ReceiptDraft, ReceiptView, Vals } from '@1994/contract';
import { bookSha, hex, Refusal, seenHash, type BookRow, type Checker } from './checker';
import type { Computer, Computers, Seen } from './computer';
import { Stop, type Plan, type Shown } from './driver';
import { KeepError, type Entry, type Head, type Keep, type Question, type Shop } from './keep';
import type { Files } from './pc.worker';
import { approve, BOXES, columnFor, KEY, keysFor, map, plain, readBox, readColumn, shownFor, type Approved } from './sccv';

type Pictures = Parameters<Seen['frame']>[0];
type Body<T> = T extends unknown ? Omit<T, 'shopId' | 'fence' | 'seq'> : never;
export type Why = 'damaged' | 'open_elsewhere' | 'full' | 'closed';
/** damaged = the kept book is not what we kept. open_elsewhere = another tab has the practice copy open, or began a new book. */
export class PracticeError extends Error {
  constructor(readonly why: Why) { super(`practice copy: ${why}`); }
}

export interface Parts { keep: Keep; checker: Checker; computers: Computers; program: Files; book: Files }
export interface Options {
  onEvent(event: LiveEvent): void;
  /** Another tab threw the book away. Nothing that this one said is true any more, and it has ended. */
  /** The book is gone. Without a reason the browser closed it, and what it held can be there or not. */
  onGone?(why?: 'open_elsewhere'): void;
  /** Milliseconds between two letters. 0 is as fast as the program takes them. */
  pace?: number;
  /** Milliseconds that the old computer stays off after a cut, so a person sees that it is off. */
  dark?: number;
  /** Milliseconds until an old computer that did not start is tried again. */
  retry?: number;
  /** The person wants the book here, whatever other tab has it. */
  take?: boolean;
}
/** Somebody who gets in the way of one entry, once. It reaches the files at one place only: after the program closed them and before
 *  anything looked at them. From there on they go the same way as the files of every other entry. */
export interface Hand {
  touch(files: Files): Files;
  /** It was not kept. `error` says who stopped it, `own` what this code saw besides, `draft` what the file and the screen said, and `cut` that the power went. */
  stopped(why: { error: unknown; cut: boolean; own?: Refusal; draft?: ReceiptDraft }): void;
  /** It was kept with its receipt. */
  kept(): void;
}
/** The disk holds something that our entry does not explain. Without a disk nobody could look. */
class Odd extends Error {
  constructor(readonly disk?: Files) { super(disk ? 'the old computer holds something that is not ours' : 'nobody could look at the old computer'); }
}
export type Lost = 'gone' | 'changed';
export type SaveAnswer = { id: string; problem?: undefined } | { id?: undefined; problem: NonNullable<Approved['problem']> };
export interface Practice {
  shopId: string;
  /** The entries that are kept with their receipt and whose record stands in the kept book as it was saved. It is worked out from that book. The
   *  words "Saved in this browser" need this. */
  stored(): ReadonlySet<string>;
  /** The entries that were saved, and whose record is gone from the kept book or is not as it was saved. */
  lost(): ReadonlyMap<string, Lost>;
  /** Takes the values of the form. The entry is kept in the browser first, so a cut only makes it wait.
   *  `looked`: a person looked and says that it is not in the book. Only then an entry that can be there is typed again. */
  save(values: Vals, id?: string, looked?: boolean): Promise<SaveAnswer>;
  /** What a person has to decide about the kept book before anything is typed again. `number` is its own, and `id` the entry that was typed then,
   *  if there was one. `files` is the disk as it was found, and `usable` says that the shop can go on with it. */
  question(): { number: string; id?: string; values?: Vals; files?: Files; usable: boolean } | undefined;
  /** The answer to the question with this number: go on with the book as it was found, or with the last good one. Then the other one is gone.
   *  When that question is not the open one any more, nothing happens. */
  choose(book: 'found' | 'last', number: string, waits?: readonly { id: string; values: Vals }[]): Promise<void>;
  /** Lets a hand at the files of the entry with this number, the next time it is typed and only then. A reload forgets it. */
  meddle(id: string, hand: Hand): void;
  /** Sends the snapshot and the whole screen again. */
  look(): void;
  /** Is the book still the one that this tab has open? When it is gone, `onGone` hears it. */
  check(): Promise<void>;
  records(): { key: string; values: Vals }[];
  /** The book as it is now, for a download. */
  files(): Files;
  /** Pulls the plug of the running computer, in the middle of a letter if need be. Then it starts again from the kept book,
   *  and an entry that was not kept yet is typed again. Done when it runs. */
  cut(): Promise<void>;
  /** A person took the book over in another tab. It ends here at once, and `onGone` hears it. */
  taken(): void;
  /** The old computer stands still, in the middle of a letter if need be, or goes on. After a minute it goes on by itself. */
  hold(on: boolean): void;
  /** Empties this browser of the practice copy and ends it. */
  clear(): Promise<void>;
  close(): void;
}

const DEVICE = 'This browser';
const MAX_TRIES = 2;
/** So long the old computer stands still for a person who was asked something and went away. */
const PATIENCE = 60000;
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const digits = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const valuesOf = (row: BookRow): Vals => Object.fromEntries(BOXES.map((b) => [b.key, readColumn(b, row.values[b.column]!)]));
const sameBytes = (a?: Uint8Array, b?: Uint8Array) => a?.length === b?.length && !a?.some((x, i) => x !== b![i]);
const same = (a: BookRow, b: BookRow) => JSON.stringify([a.number, a.key, a.bytes]) === JSON.stringify([b.number, b.key, b.bytes]);
/** The customers of `b` that are new there or not as in `a`. */
const changedRows = (a: BookRow[], b: BookRow[]) => b.filter((row) => !a.some((old) => same(old, row)));
/** Where the customers begin in their file, how many there are, and how long one is. */
function shape(file: Uint8Array) {
  const v = new DataView(file.buffer, file.byteOffset, file.length);
  return { count: v.getUint32(4, true), start: v.getUint16(8, true), size: v.getUint16(10, true) };
}

export async function runPractice(parts: Parts, { onEvent, onGone, pace = 25, dark = 1500, retry = 3000, take: takes }: Options): Promise<Practice> {
  const { keep, checker, computers, program, book } = parts;
  let shop: Shop;
  let line: Entry[];
  let questions: Question[];
  let head: Head;
  try {
    shop = await keep.shop({ shopId: crypto.randomUUID(), deviceId: crypto.randomUUID() }, takes);
    const kept = await keep.load();
    line = kept.line;
    questions = kept.questions;
    head = kept.head ?? { rev: 0, sha: await bookSha(book), files: book };
  } catch (error) { throw error instanceof KeepError ? new PracticeError(error.why === 'full' ? 'full' : error.why === 'gone' || error.why === 'open_elsewhere' ? 'open_elsewhere' : 'closed') : error; }
  // The kept book must be byte for byte what was kept. We never type into another one.
  if ((await bookSha(head.files)) !== head.sha) throw new PracticeError('damaged');
  checker.rows(head.files);

  let ended = false;
  let seq = 0;
  let eventNo = 0;
  let power: Power = 'on';
  let cuts = 0;
  let desk: { computer: Computer; head: Head } | undefined; // the computer that stands on the desk, and the book that it was given
  /** The disk of the computer whose plug was pulled last, whether the entry that was in it has looked at it, and the book of the one that stood there without an entry. */
  let pulled: { disk: Promise<Files | undefined>; taken: boolean; stood?: Head } | undefined;
  const emit = (body: Body<LiveEvent>) => { if (!ended) onEvent({ ...body, shopId: shop.shopId, fence: 1, seq: ++seq } as LiveEvent); };

  // ---------- one after the other ----------
  let last: Promise<unknown> = Promise.resolve();
  /** Runs this step when all steps before it have ended, well or badly. Inside a step nobody else changes the book, the line or the questions. */
  const inTurn = <T>(step: () => Promise<T>): Promise<T> => {
    const mine = last.then(step);
    last = mine.catch(() => undefined);
    return mine;
  };

  // ---------- the picture ----------
  let picture: { frame: number; cells: Uint8Array; colours: Uint8Array; cursor: [number, number] } | undefined;
  const wholeScreen = () => {
    if (picture) emit({ t: 'screen', full: true, frame: picture.frame, rows: 25, cols: 80, cells: base64(picture.cells), colours: base64(picture.colours), cursor: picture.cursor, table: map.text.screen.table });
  };
  const onFrame = ({ cells, colours, cursor }: Pictures) => {
    const old = picture;
    picture = { frame: (old?.frame ?? 0) + 1, cells, colours, cursor };
    if (!old) return wholeScreen();
    const changed = [];
    for (let row = 0; row < 25; row++) {
      const [a, b] = [row * 80, row * 80 + 80];
      const [now, paint] = [cells.subarray(a, b), colours.subarray(a, b)];
      if (now.some((x, i) => x !== old.cells[a + i]) || paint.some((x, i) => x !== old.colours[a + i])) changed.push({ row, cells: base64(now), colours: base64(paint) });
    }
    emit({ t: 'screen', full: false, frame: picture.frame, baseFrame: old.frame, changed, cursor });
  };

  // ---------- the line ----------
  const active = (e: Entry) => e.view.state === 'waiting' || e.view.state === 'typing' || e.view.state === 'checking';
  const next = () => line.find(active);
  const place = (e: Entry) => line.filter(active).indexOf(e);
  const step = (e: Entry, change: Partial<JobInSnapshot>) => {
    const { queuePosition: _place, reason: _old, ...view } = e.view;
    e.view = { ...view, ...change, stateVersion: view.stateVersion + 1 };
  };
  /** What this browser has written down of each entry, by its version. */
  let written = new Map(line.map((e) => [e.view.id, e.view.stateVersion]));
  const wrote = (e: Entry) => { written.set(e.view.id, e.view.stateVersion); };
  const isSaved = (e: Entry) => e.view.state === 'saved';
  let missing: { head: Head; of: number; lost: Map<string, Lost> } | undefined;
  const keyOf = ({ row, view }: Entry) => row?.key ?? view.receipt?.changedRowKey;
  const savedAt = ({ view }: Entry) => view.receipt?.rev ?? 0;
  /** The saved entries whose record is not in the kept book as it was saved. Worked out anew for each book and never written down. */
  function lost(): ReadonlyMap<string, Lost> {
    const saved = line.filter(isSaved);
    if (missing?.head === head && missing.of === saved.length) return missing.lost;
    const rows = checker.rows(head.files);
    const found = new Map<string, Lost>();
    // An entry of an older version of this page has only its receipt.
    const own = (e: Entry) => rows.some((now) => now.key === keyOf(e) && (e.row ? JSON.stringify(now.bytes) === JSON.stringify(e.row.bytes) : !!e.view.receipt?.fields.every((f) => f.key === KEY || f.found === undefined || valuesOf(now)[f.key] === f.found)));
    // One record is the proof of one entry: the newest whose own record it is. When somebody deletes a customer at the old computer, the program gives
    // the number to the next one, and an old file can bring the first one back.
    const newest = [...saved].reverse().sort((a, b) => savedAt(b) - savedAt(a));
    const proofOf = new Map<string | undefined, Entry>();
    for (const e of newest) if (!proofOf.has(keyOf(e)) && own(e)) proofOf.set(keyOf(e), e);
    for (const e of saved) {
      const key = keyOf(e);
      if (proofOf.get(key) === e) continue;
      // The record under its number was changed, unless it is the one of another entry.
      const changed = e.row && rows.some((now) => now.key === key) && !proofOf.has(key) && newest.find((x) => keyOf(x) === key) === e;
      found.set(e.view.id, changed ? 'changed' : 'gone');
    }
    missing = { head, of: saved.length, lost: found };
    return found;
  }
  /** What the page hears of an entry. A saved one whose record is no longer there is not saved any more. Each new book can change that, so the
   *  number of the book goes into the version. */
  function told(e: Entry): JobInSnapshot {
    if (!isSaved(e)) return e.view;
    const stateVersion = e.view.stateVersion + head.rev;
    const how = lost().get(e.view.id);
    if (!how) return { ...e.view, stateVersion };
    const { receipt: _old, ...view } = e.view;
    return { ...view, stateVersion, state: 'undone', reason: `row_${how}` };
  }
  const tellJob = (e: Entry) => { emit({ t: 'job', headRev: head.rev, ...told(e) } as Body<LiveEvent>); };
  /** Entries that a person sent and that wait for their turn to be written down. */
  const arriving = new Map<string, JobInSnapshot>();
  /** The version that the page heard last of an entry before it was written down. When that fails, the next try needs a higher one to be heard. */
  const heard = new Map<string, number>();

  function look() {
    for (const e of line.filter(active)) if (e.view.state === 'waiting') e.view.queuePosition = place(e);
    const jobs = [...line.map(told), ...[...arriving.values()].filter(({ id }) => !line.some((e) => e.view.id === id))];
    eventNo = Math.max(eventNo, jobs.reduce((n, view) => n + view.stateVersion, 0));
    emit({ t: 'snapshot', headRev: head.rev, eventNo, rightsVersion: 1, power, paused: held !== undefined, jobs });
    wholeScreen();
    emit({ t: 'keyboard', holder: 'driver', mine: false });
  }

  // ---------- the old computers ----------
  /** Since when a person holds them, and how long they were held before. That is not time in which the program typed. */
  let held: number | undefined;
  let release: ReturnType<typeof setTimeout> | undefined;
  let stood = 0;
  const time = () => (held ?? performance.now()) - stood;
  async function computer(files: Files) {
    if (ended) throw new Stop('stopped', 'the practice copy was closed');
    const pc = computers.make({ frame: onFrame, tell: (step) => { listen(step); } });
    try {
      await pc.start([...program, ...files], new Date());
      if (ended) throw new Stop('stopped', 'the practice copy was closed');
      return pc;
    } catch (error) { pc.end(); throw error; } // nobody else knows it yet, so whatever stops the start also ends it here
  }
  /** The book on a disk. The program itself must be unchanged. */
  function bookOn(disk: Files): Files {
    const found = new Map(disk);
    for (const [name, bytes] of program) {
      const now = found.get(name);
      if (!now || hex(now) !== hex(bytes)) throw new Refusal('program', name, 'the program changed its own file');
      found.delete(name);
    }
    return [...found];
  }
  /** The files in the order of the older book. None may be new or gone. */
  function sameFiles(now: Files, parent: Files): Files {
    const found = new Map(now);
    const strange = now.find(([name]) => !parent.some(([n]) => n === name))?.[0];
    if (strange || found.size !== parent.length) throw new Refusal('files', strange ?? map.file, 'a file is new or gone');
    return parent.map(([name]) => [name, found.get(name)!]);
  }
  /** Is this disk the book with this number, and the program with it? */
  const holds = async (disk: Files, sha: string) => { try { return (await bookSha(bookOn(disk))) === sha; } catch { return false; } };

  function planFor(number: string, values: Vals): Plan {
    return {
      code: digits(number), print: map.screenPrint, pace,
      boxes: BOXES.map((box) => ({
        key: box.key, at: box.at, number: box.kind === 'number',
        type: checker.encode(keysFor(box, values[box.key]!)), want: checker.encode(shownFor(box, values[box.key]!)),
      })),
    };
  }

  /** What the file, the reopened screen and the request say, each from its own source. The checker compares them, and believes none of it.
   *  `own` is what we saw to be wrong ourselves. The checker is asked all the same, and with an `own` nothing is kept whatever it says. */
  function draftFor(job: Extract<PracticeJob, { kind: 'add' }>, parent: Head, files: Files, sha: string, shown: Shown | undefined, ms: number): { draft: ReceiptDraft; own?: Refusal } {
    const before = checker.rows(parent.files);
    const after = checker.rows(files);
    const added = after.filter((r) => !before.some((b) => b.key === r.key));
    const row = added[0];
    const pairs = <T>(give: (box: (typeof BOXES)[number], i: number) => T) => Object.fromEntries(BOXES.map((box, i) => [box.key, give(box, i)]));
    const moved = before.find((b) => !after.some((r) => r.number === b.number && JSON.stringify(r.bytes) === JSON.stringify(b.bytes)));
    const own = moved ? new Refusal('old_row', moved.key, 'an old row changed')
      : added.length !== 1 ? new Refusal('new_row', map.file, 'expected one new row')
      : !shown ? new Refusal('screen', map.file, 'the program does not find the new customer') : undefined;
    const key = row?.key ?? '';
    return { own, draft: {
      jobId: job.id, place: 'practice', kind: 'add', parentRev: parent.rev, sha, ms,
      otherFilesChanged: files.filter(([name, bytes]) => name !== map.file && hex(bytes) !== hex(parent.files.find(([n]) => n === name)![1])).map(([name]) => name).sort(),
      file: map.file, changedRowKey: key, fileRowKey: key, screenRowKey: shown ? checker.decode(shown.code) : '',
      asked: job.values,
      screenReadback: shown ? pairs((box, i) => readBox(box, checker.decode(shown.boxes[i]!))) : {},
      found: row ? pairs((box) => readColumn(box, row.values[box.column]!)) : {},
      askedBytes: pairs((box) => hex(checker.encode(columnFor(box, job.values[box.key]!)))),
      // As they stand in the file, without the spaces that fill the column: before a number, after everything else.
      foundBytes: row ? pairs((box) => row.bytes[box.column]!.replace(box.kind === 'number' ? /^(20)+/ : /(20)+$/, '')) : {},
      notSeenOnScreen: [], reopenedSame: true, oldRowsSame: true, rowsBefore: before.length, rowsAfter: after.length,
    } };
  }

  const hands = new Map<string, Hand>();
  const allowed = new Set(map.sideChanges.map((s) => s.file));
  const days = new Set(map.sideChanges.flatMap((s) => ('column' in s && s.column ? [s.column] : [])));

  /** Is everything that is not as in the older book the work of this entry? That is one new customer at the end with our number, whose boxes
   *  hold our words or nothing, the count and the day in the head of that file, and its index. All other bytes of every file are as before.
   *  The index is not read here: that an index of ours points to the right customer, the second old computer shows. */
  function explains(disk: Files, parent: Files, number: string, values: Vals): boolean {
    let files: Files;
    try { files = sameFiles(bookOn(disk), parent); } catch { return false; }
    const [a, b] = [parent, files].map((f) => f.find(([name]) => name === map.file)![1]) as [Uint8Array, Uint8Array];
    const [old, now] = [shape(a), shape(b)];
    const grown = now.count - old.count;
    const others = files.every(([name, bytes], i) => name === map.file || (grown === 1 && allowed.has(name)) || sameBytes(bytes, parent[i]![1]));
    const rowsEnd = old.start + old.count * old.size;
    if (!others || grown < 0 || grown > 1 || now.start !== old.start || now.size !== old.size || a[0] !== b[0]) return false;
    if (!sameBytes(a.subarray(8, rowsEnd), b.subarray(8, rowsEnd))) return false;
    if (grown === 0) return sameBytes(a.subarray(rowsEnd), b.subarray(rowsEnd));
    const end = rowsEnd + now.size;
    if (b.length < end || b.length > end + 1 || (b.length > end && b[end] !== 0x1a)) return false;
    let row: BookRow | undefined;
    try { row = checker.rows(files).find((x) => x.number === now.count) ?? checker.rows(files).filter((x) => x.key === number).at(-1); } catch { return false; }
    if (!row || row.key !== number) return false;
    return Object.entries(row.values).every(([column, text]) => {
      const box = BOXES.find((x) => x.column === column);
      if (!text.trim() || column === map.keyColumn || days.has(column)) return true;
      return !!box && row.bytes[column]!.replace(/^(20)+|(20)+$/g, '') === hex(checker.encode(columnFor(box, values[box.key]!))).replace(/^(20)+|(20)+$/g, '');
    });
  }

  /** Can this customer of a book be our entry? The number that we typed it under, or the same name, is enough to say so. */
  const canBe = (entry: Entry, row: BookRow) => row.key === entry.number
    || (entry.job.kind === 'add' && readColumn(BOXES[0]!, row.values[BOXES[0]!.column]!).trim() === entry.job.values[BOXES[0]!.key]);
  /** The same words in every box. */
  const isSame = ({ job }: Entry, row: BookRow) => job.kind === 'add' && BOXES.every((b) => plain(row.values[b.column] ?? '').trim() === plain(columnFor(b, job.values[b.key] ?? '')).trim());
  let judged: { files?: Files; ok: boolean } | undefined; // the page asks with every picture, and the answer of a disk stays the same
  const isUsable = (q: Question) => {
    if (!q.files || q.from !== head.sha) return false;
    if (judged?.files !== q.files) {
      judged = { files: q.files, ok: true };
      // Every file of it must be whole. From a book with a broken file the checker lets no entry be saved any more.
      try { checker.records(sameFiles(bookOn(q.files), head.files)); } catch { judged.ok = false; }
    }
    return judged.ok;
  };

  /** Questions that this browser had no room for. They are open in this tab only. */
  const unwritten = new Set<Question>();
  /** Keeps the disk as it was found and asks about it. From here on nothing is typed. The entry with this number was typed then.
   *  Without files nobody could read the disk, and something can have been done on it.
   *  It is only written down on top of the book and the entry that this page knows. When another tab was faster, we look at what is there now. */
  async function ask(id: string | undefined, from: Head, files?: Files) {
    for (let tries = 0; ; tries++) {
      const entry = line.find((e) => e.view.id === id && !isSaved(e));
      // Nobody could look, and another tab has gone on with this entry since then.
      if (!files && id !== undefined && entry?.view.state !== 'typing' && entry?.view.state !== 'checking') return;
      const asking = entry && { ...entry, view: { ...entry.view } };
      if (asking) step(asking, { state: 'unsure', reason: files ? 'somebody_else' : 'computer_lost' });
      const question: Question = { id: crypto.randomUUID(), n: (questions.at(-1)?.n ?? 0) + 1, entry: entry?.view.id, from: from.sha, files };
      try {
        await keep.ask(question, head, asking, entry && written.get(entry.view.id));
        if (asking) wrote(asking);
      } catch (first) {
        let error = first;
        if (moved(error) && tries < 5) try { await takeOver(); continue; } catch (closed) { error = closed; }
        if (gone(error)) return;
        unwritten.add(question);
        // The browser cannot write it down. It stays open here, and the entry is known there as one whose computer was lost.
        console.warn('The question is only open in this tab.', error);
      }
      questions.push(question);
      // The question and the state of the entry come out together.
      if (asking) { line[line.indexOf(entry!)] = asking; tellJob(asking); } else look();
      return;
    }
  }

  /** Every new step asks this first. So nothing goes on in secret after the plug was pulled. */
  const powered = (since: number) => { if (cuts !== since || ended) throw new Stop('stopped', 'the power was cut'); };

  async function run(entry: Entry) {
    const job = entry.job as Extract<PracticeJob, { kind: 'add' }>;
    const before = cuts;
    const stands = desk; // it has the last good book, or it would have left
    const parent = stands?.head ?? head;
    const number = String(Math.max(0, ...checker.rows(parent.files).map((r) => Number(r.key))) + 1);
    const plan = planFor(number, job.values);
    entry.tries++;
    entry.number = number;
    const hand = hands.get(job.id);
    hands.delete(job.id);
    let said: ReturnType<typeof draftFor> | undefined;
    step(entry, { state: 'typing' });
    // The computer that is on, and the question whether its disk holds nothing but our work.
    let on: { pc: Computer; fits(disk: Files): boolean | Promise<boolean> } | undefined;
    let began = false;
    let seen: Files | undefined; // the last disk that was read, when it was ours
    try {
      await keep.put(entry); // so a page that closes now knows that it can have been typed
      wrote(entry);
      tellJob(entry);
      powered(before);
      const started = time();
      listen = (s) => {
        if ('key' in s) emit({ t: 'box', jobId: job.id, key: s.key, phase: s.phase });
        else { step(entry, { state: 'checking' }); tellJob(entry); }
      };
      const pc = stands?.computer ?? await computer(parent.files);
      desk = undefined;
      on = { pc, fits: (disk) => explains(disk, parent.files, number, job.values) };
      powered(before);
      began = true;
      await pc.type(plan);
      powered(before);
      const machineDays = await pc.days();
      const disk = await pc.last();
      on = undefined;
      if (!explains(disk, parent.files, number, job.values)) throw new Odd(disk);
      seen = disk;
      const clean = sameFiles(bookOn(disk), parent.files);
      const files = hand ? hand.touch(clean) : clean;
      const sha = await bookSha(files);
      powered(before);
      const second = await computer(files);
      // The plug was pulled while it started and nobody had it on yet. The disk before it was ours to the byte, so there is nothing to ask.
      if (cuts !== before && !(await pulled?.disk)) { second.end(); powered(before); }
      on = { pc: second, fits: (now) => holds(now, sha) };
      const shown = await second.open(plan);
      if (!(await holds(await second.files(), sha))) throw new Refusal('files', map.file, 'the files changed while we only looked');
      said = draftFor(job, parent, files, sha, shown, Math.round(time() - started));
      const { draft, own } = said;
      const strange = draft.otherFilesChanged.find((name) => !allowed.has(name));
      if (strange) throw new Refusal('files', strange, 'this file must not change');
      const verdict = checker.check({ job, map, parentRev: parent.rev, parentSha: parent.sha, machineDays, draft }, parent.files, files);
      if (own) throw own;
      if (verdict.sha !== sha) throw new Refusal('sha', map.file, 'the checker counted another book');

      const rev = parent.rev + 1;
      const key = verdict.receipt.kind === 'add' ? verdict.receipt.fileRowKey : '';
      const saved: Entry = { ...entry, view: { ...entry.view }, row: checker.rows(files).find((row) => row.key === key) };
      step(saved, { state: 'saved', receipt: view(verdict.receipt as Extract<ReceiptDraft, { kind: 'add' }>, rev) });
      const nextHead = { rev, sha, files };
      powered(before);
      await keep.save(nextHead, saved, parent);
      // From here on it is true: the browser has finished writing both.
      line[line.indexOf(entry)] = saved;
      wrote(saved);
      head = nextHead;
      on = undefined;
      // The second computer already holds the new book, so it stays on the desk for the next entry.
      if (cuts === before) desk = { computer: second, head: nextHead };
      else if (pulled) pulled.stood = nextHead;
      changedBytes(parent.files, files);
      const { values } = job;
      emit({ t: 'record', op: 'upsert', rev, formId: map.formId, key, rowVersion: 1, hash: await seenHash(values), values });
      tellJob(saved);
      hand?.kept();
      // Cut in this last moment: the entry is kept, and only its computer is gone.
      if (cuts === before) await second.rest().catch(() => undefined);
    } catch (error) {
      if (ended) return on?.pc.end();
      let odd = error instanceof Odd ? error : undefined;
      if (on) {
        // Before this computer goes, we look at all of its files once more.
        const disk = await lastLook(on.pc);
        on.pc.end();
        if (error instanceof Stop && error.how === 'touched') { began = false; odd = new Odd(disk); }
        else if (disk ? !(await on.fits(disk)) : began) odd = new Odd(disk ?? seen);
      }
      if (pulled) pulled.taken = true;
      if (ended) return;
      const cut = cuts !== before;
      hand?.stopped({ error, cut, ...said });
      if (!odd) return failed(entry, error, cut || !!hand);
      if (error === odd) console.warn('The practice copy stops and asks.', odd.message);
      else console.warn('The practice copy stops and asks.', odd.message, error);
      if (!began) entry.number = undefined;
      await ask(entry.view.id, parent, odd.disk);
    }
  }
  let listen: Seen['tell'] = () => undefined;
  /** All files of a computer that is about to go. When the plug is pulled before or during this look, the cut has read them. */
  async function lastLook(pc: Computer) {
    const disk = pulled ? undefined : await pc.last().catch(() => undefined);
    if (!pulled) return disk;
    pulled.taken = true;
    return disk ?? pulled.disk;
  }
  /** Takes a computer off the desk that does not hold the last good book any more. What somebody typed into it is kept first. */
  async function leave() {
    const old = desk!;
    desk = undefined;
    const disk = await lastLook(old.computer);
    old.computer.end();
    if (!ended && !(disk && (await holds(disk, old.head.sha)))) await ask(undefined, old.head, disk);
  }

  /** Another page was faster. What it kept is what is true, so this page takes it over and goes on from there. */
  async function takeOver() {
    const kept = await keep.load();
    written = new Map(kept.line.map((e) => [e.view.id, e.view.stateVersion]));
    for (const e of kept.line) {
      const mine = line.find((x) => x.view.id === e.view.id)?.view;
      // The page has already heard of a higher number, and would not believe a lower one.
      if (mine && (mine.state !== e.view.state || mine.reason !== e.view.reason) && mine.stateVersion >= e.view.stateVersion) e.view = { ...e.view, stateVersion: mine.stateVersion + 1 };
    }
    // What this browser had no room for is only known here. There the entry still looks as if it is being typed.
    const asking = (e: Entry) => e.view.state !== 'saved' && [...unwritten].some((q) => q.entry === e.view.id);
    line = kept.line.map((e) => (asking(e) && line.find((x) => x.view.id === e.view.id)) || e);
    questions = [...kept.questions, ...unwritten];
    head = kept.head ?? head;
    look();
    goOn();
  }
  let elsewhere = false;
  const endHere = (why?: 'open_elsewhere') => { if (!ended) { elsewhere = why !== undefined; close(); onGone?.(why); } };
  const moved = (error: unknown) => error instanceof KeepError && error.why === 'moved';
  /** True when the book was thrown away. Then this page has nothing more to say about it. */
  const gone = (error: unknown) => {
    if (!(error instanceof KeepError) || (error.why !== 'gone' && error.why !== 'lost')) return false;
    endHere(error.why === 'gone' ? 'open_elsewhere' : undefined);
    return true;
  };

  async function failed(entry: Entry, error: unknown, inTheWay: boolean) {
    if (ended) return;
    if (moved(error)) {
      try { return await takeOver(); } catch (closed) { error = closed; }
    }
    if (gone(error)) return;
    if (error instanceof KeepError) step(entry, { state: 'set_aside', reason: error.why === 'full' ? 'storage_full' : `storage_${error.why}` });
    else if (error instanceof Stop && error.how === 'refused') step(entry, { state: 'refused', reason: error.reason });
    // A person who pulls the plug or changes the files on purpose takes no try away from the entry.
    else if (inTheWay) { entry.tries--; step(entry, { state: 'waiting' }); }
    else if (entry.tries < MAX_TRIES) { console.warn('The practice copy tries again.', error); step(entry, { state: 'waiting' }); }
    else step(entry, { state: 'set_aside', reason: error instanceof Error ? error.message : String(error) });
    // Its computer is gone and held nothing but this try. So the number is free again, and says nothing about this entry.
    entry.number = undefined;
    if (entry.view.state === 'waiting') entry.view.queuePosition = place(entry);
    // If even this cannot be kept, the entry is still in the line there and is tried again next time.
    try { await keep.put(entry); wrote(entry); } catch (why) {
      if (gone(why)) return;
      if (moved(why)) return takeOver().catch((closed: unknown) => { if (!gone(closed)) tellJob(entry); });
    }
    tellJob(entry);
  }

  const view = (r: Extract<ReceiptDraft, { kind: 'add' }>, rev: number): ReceiptView => ({
    jobId: r.jobId, place: 'practice', kind: 'add', rev, device: DEVICE, file: r.file, changedRowKey: r.changedRowKey, rowsBefore: r.rowsBefore, rowsAfter: r.rowsAfter, ms: r.ms,
    fields: [
      // The copy picks the number like the program in a shop does, so nobody asked for it.
      { key: KEY, shown: r.screenRowKey, found: r.fileRowKey },
      ...BOXES.map(({ key }) => ({ key, asked: r.asked[key], shown: r.screenReadback[key], found: r.found[key] })),
    ],
    hidden: [],
  });

  const customerFile = (files: Files) => files.find(([name]) => name === map.file)![1];
  /** The bytes of the customer file that are new, in pieces. Two pieces with fewer than 8 old bytes between them are one. */
  function changedBytes(before: Files, after: Files) {
    const [a, b] = [customerFile(before), customerFile(after)];
    let from = -1;
    let last = -1;
    const send = () => { if (from >= 0) emit({ t: 'bytes', file: map.file, at: from, hex: hex(b.subarray(from, last + 1)) }); };
    for (let i = 0; i < b.length; i++) {
      if (a[i] === b[i]) continue;
      if (from < 0 || i - last > 8) { send(); from = i; }
      last = i;
    }
    send();
  }

  /** Is there an entry to type? */
  const ready = () => !questions.length && !!next();
  let stand = false; // after an answer the old computer shows the book that the person took
  let going = false;
  /** Puts the next step of the line behind all others. It types one entry at most, so a save or an answer never waits for more than one. */
  function goOn() {
    if (going || ended) return;
    going = true;
    void inTurn(async () => {
      going = false;
      if (ended || power !== 'on') return;
      if (desk && desk.head.sha !== head.sha) await leave();
      else if (ready()) {
        const e = next()!;
        try { await run(e); } catch (error) {
          console.error(error);
          const mine = line.find((x) => x.view.id === e.view.id);
          if (mine && active(mine)) { step(mine, { state: 'set_aside', reason: String(error) }); tellJob(mine); }
        }
        line.filter(active).forEach((w) => { if (w.view.state === 'waiting') { step(w, { state: 'waiting', queuePosition: place(w) }); tellJob(w); } });
      } else {
        if (stand && !desk && !questions.length) await idle();
        stand = false;
        return;
      }
      goOn();
    }).catch((error: unknown) => { console.error(error); });
  }
  async function idle() {
    const given = head;
    const since = cuts;
    try {
      const pc = await computer(given.files);
      if (cuts !== since) return;
      desk = { computer: pc, head: given };
      await pc.rest();
    } catch (error) { console.warn('The old computer did not start. The next entry starts one.', error); }
  }

  const choose: Practice['choose'] = (which, number, waits = []) => inTurn(async () => {
    const [question] = questions;
    if (ended || question?.id !== number) return;
    if (which === 'found' && !isUsable(question)) throw new Error('The shop cannot go on with the book as it was found.');
    const good = head;
    let found: Head | undefined;
    if (which === 'found') {
      const files = sameFiles(bookOn(question.files!), good.files);
      found = { rev: good.rev + 1, sha: await bookSha(files), files };
    }
    const [before, after] = [good, found ?? good].map(({ files }) => checker.rows(files)) as [BookRow[], BookRow[]];
    const fresh = changedRows(before, after);
    // No entry is typed while it can be in the book. That is asked of every one that is not saved, whatever became of it: a person can have typed it
    // by hand. One that was in doubt before can also be one of the older customers.
    const answered = new Map<Entry, Entry>();
    for (const e of line) {
      const was = e.view.id === question.entry;
      if (isSaved(e) || (!found && !was)) continue;
      const doubt = (e.doubt ? after : fresh).some((row) => canBe(e, row));
      // "The same words are in the book" was said about the book before.
      const old = e.view.reason === 'same_words';
      if (!was && !doubt && !old) continue;
      const then: Entry = { ...e, tries: 0, doubt, number: doubt ? e.number : undefined, view: { ...e.view } };
      const more = questions.some((q) => q !== question && q.entry === e.view.id);
      step(then, more ? { state: 'unsure', reason: 'somebody_else' } : doubt || !was ? { state: 'unsure', reason: 'may_be_there' } : { state: 'waiting' });
      answered.set(e, then);
    }
    // So is an entry that this browser could not write down. The phone still has it, and sends it again one day.
    const more = found ? waits.map((w) => ({ id: w.id, values: approve(w.values).values })) : [];
    const late: Entry[] = [];
    for (const { id, values } of more) {
      if (!values || line.some((e) => e.view.id === id)) continue;
      const entry = { ...newEntry(id, values, late.length), doubt: true };
      if (!fresh.some((row) => canBe(entry, row))) continue;
      step(entry, { state: 'unsure', reason: 'may_be_there' });
      late.push(entry);
    }
    const known = !unwritten.has(question);
    try { await keep.choose(question, good, found, [...answered.values(), ...late], known); [...answered.values(), ...late].forEach(wrote); } catch (error) {
      if (gone(error)) return;
      // Another tab was faster. The computer that stands here has an older book now, and it is looked at before it goes.
      if (moved(error)) { stand = true; return takeOver(); }
      // To go back to the last good book needs no room: only the question goes.
      if (found || !(error instanceof KeepError) || error.why !== 'full') throw error;
      await keep.choose(question, good, undefined, [], known);
    }
    unwritten.delete(question);
    questions = questions.filter((q) => q !== question);
    line = line.map((e) => answered.get(e) ?? e);
    line.push(...late);
    if (found) {
      head = found;
      const { rev } = found;
      if (customerFile(good.files).length <= customerFile(found.files).length) changedBytes(good.files, found.files);
      const about = { t: 'record', rev, formId: map.formId, rowVersion: rev } as const;
      for (const row of fresh) { const values = valuesOf(row); emit({ ...about, key: row.key, op: 'upsert', hash: await seenHash(values), values }); }
      for (const { key } of before.filter((old) => !after.some((row) => row.key === old.key))) emit({ ...about, key, op: 'delete' });
    }
    look();
    stand = true;
    goOn();
  });

  const say = (to: Power) => { power = to; look(); };
  const pause = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
  function hold(on: boolean) {
    if (ended || on === (held !== undefined)) return;
    clearTimeout(release);
    if (on) release = setTimeout(() => { hold(false); }, PATIENCE);
    if (held === undefined) held = performance.now(); else { stood += performance.now() - held; held = undefined; }
    computers.hold(on);
    emit({ t: 'line', paused: on });
  }
  /** The plug itself goes at once. What was on the disk, and the new start, wait for their turn. */
  async function cut() {
    if (power !== 'on' || ended) return;
    cuts++;
    const stands = desk?.head;
    desk = undefined;
    picture = undefined;
    const mine = pulled = { disk: computers.cut().catch(() => undefined), taken: false, stood: stands };
    say('stopped');
    await inTurn(async () => {
      const disk = await mine.disk;
      pulled = undefined;
      // No entry was in it, or it was kept already. Somebody can have worked there all the same, also when nobody can read it any more.
      const was = mine.stood ?? (mine.taken || !disk ? undefined : head);
      if (was && !ended && !(disk && (await holds(disk, was.sha)))) await ask(undefined, was, disk);
    }).catch((error: unknown) => { console.error(error); });
    await pause(dark);
    if (ended) return;
    say('starting');
    // The new worker reads the engine again. Without a network that can fail, so it goes on trying and the page goes on saying "starting".
    // Between two tries the others have their turn.
    while (!ended && !(await inTurn(startAgain))) await pause(retry);
  }
  async function startAgain() {
    if (ended) return true;
    const given = head;
    try { desk = { computer: await computer(given.files), head: given }; } catch (error) {
      console.warn('The practice copy did not start again.', error);
      return false;
    }
    if (ended) { desk.computer.end(); return true; }
    // An entry that comes while it goes to rest waits for "on".
    if (!ready()) await desk.computer.rest().catch((error: unknown) => { console.warn(error); });
    say('on');
    goOn();
    return true;
  }

  const check = () => (ended ? Promise.resolve() : keep.here()).catch((error: unknown) => { if (!gone(error)) console.warn(error); });
  keep.lost(() => { void check(); });

  const close = () => {
    ended = true;
    clearTimeout(release);
    computers.end();
    keep.close();
  };

  /** The same tap once more. An entry that a person has to decide about is tried again under its own number, because another page can have saved it meanwhile.
   *  But never while a question is open about it. While it can be in the book, only a person who looked can send it again: a page also sends an entry
   *  again by itself when it was closed too early, and that is no answer. `seen` is the book that the person looked at. Of another book it says nothing.
   *  And a button is not the last gate: when a customer with the very same words is in the book, the person is asked once more. */
  function known(id: string, values: Vals, seen?: string) {
    const looked = seen === head.sha;
    const old = line.find((e) => e.view.id === id);
    if (!old) return undefined;
    if (old.job.kind !== 'add' || JSON.stringify(old.job.values) !== JSON.stringify(values)) throw new Error('Job number reused with a different body');
    // The record of another customer with the same words, who is saved, is not this one.
    const ofAnother = (row: BookRow) => line.some((e) => e !== old && isSaved(e) && !lost().has(e.view.id) && keyOf(e) === row.key);
    const canBeThere = old.doubt && checker.rows(head.files).some((row) => (looked ? isSame(old, row) && !ofAnother(row) : canBe(old, row)));
    const waits = !questions.some((q) => q.entry === id) && ['set_aside', 'conflict', 'unsure'].includes(old.view.state);
    // The same question comes again, so the page has to say why.
    if (waits && canBeThere && looked) step(old, { state: 'unsure', reason: 'same_words' });
    if (waits && !canBeThere) {
      old.tries = 0;
      if (looked) old.doubt = false;
      step(old, { state: 'waiting' });
      old.view.queuePosition = place(old);
      goOn();
    }
    tellJob(old);
    return { id };
  }
  const newEntry = (id: string, values: Vals, after = 0): Entry => ({
    n: (line.at(-1)?.n ?? 0) + 1 + after, tries: 0,
    job: { id, ...shop, placeVersion: 1, place: 'practice', kind: 'add', formId: map.formId, formVersion: map.version, values },
    view: { id, kind: 'add', state: 'waiting', stateVersion: heard.get(id) ?? 1, queuePosition: line.filter(active).length },
  });
  async function take(id: string, values: Vals, seen?: string): Promise<SaveAnswer> {
    if (ended) throw new PracticeError('open_elsewhere');
    // Another tab can have answered the question, and even have saved the entry.
    if (questions.some((q) => q.entry === id)) try { await takeOver(); } catch (error) { if (gone(error)) throw new PracticeError('open_elsewhere'); }
    const old = known(id, values, seen);
    if (old) return old;
    const entry = newEntry(id, values);
    try { await keep.put(entry); } catch (first) {
      let error = first;
      if (moved(first)) try { await takeOver(); const theirs = known(id, values, seen); if (theirs) return theirs; } catch (closed) { error = closed; }
      if (gone(error)) throw new PracticeError('open_elsewhere');
      throw error instanceof KeepError ? new PracticeError(error.why === 'full' ? 'full' : 'closed') : error;
    }
    wrote(entry);
    line.push(entry);
    tellJob(entry);
    goOn();
    return { id };
  }

  await inTurn(async () => {
    // Somebody closed the page while this entry was typed. Its computer is gone, and nobody can see any more what was on it.
    for (let e; !ended && (e = line.find((x) => x.view.state === 'typing' || x.view.state === 'checking'));) await ask(e.view.id, head);
    look();
    const given = head;
    desk = { computer: await computer(given.files), head: given };
    if (!ready()) await desk.computer.rest();
  }).catch((error: unknown) => { close(); throw elsewhere ? new PracticeError('open_elsewhere') : error; });
  goOn();

  return {
    shopId: shop.shopId, look, close, cut, hold, choose,
    question() {
      const [q] = questions;
      const job = q && line.find((e) => e.view.id === q.entry)?.job;
      return q && { number: q.id, id: q.entry, values: job?.kind === 'add' ? job.values : undefined, files: q.files, usable: isUsable(q) };
    },
    meddle: (id, hand) => { hands.set(id, hand); },
    check, taken: () => { endHere('open_elsewhere'); },
    stored: () => new Set(line.filter((e) => isSaved(e) && !lost().has(e.view.id)).map((e) => e.view.id)),
    lost,
    records: () => checker.rows(head.files).map((r) => ({ key: r.key, values: valuesOf(r) })),
    files: () => head.files.map(([name, bytes]) => [name, bytes.slice()]),
    async save(values, id = crypto.randomUUID(), looked = false) {
      const ok = approve(values);
      if (ok.problem) return { problem: ok.problem };
      // Another step can take a while. Until this one has its turn, the page hears that the entry waits.
      if (!arriving.has(id) && !line.some((e) => e.view.id === id)) {
        const stateVersion = (heard.get(id) ?? 0) + 1;
        heard.set(id, stateVersion);
        const view: JobInSnapshot = { id, kind: 'add', state: 'waiting', stateVersion, queuePosition: line.filter(active).length + arriving.size };
        arriving.set(id, view);
        emit({ t: 'job', headRev: head.rev, ...view } as Body<LiveEvent>);
      }
      const seen = looked ? head.sha : undefined;
      return inTurn(async () => {
        arriving.delete(id);
        try { return await take(id, ok.values, seen); } catch (error) { look(); throw error; }
      });
    },
    async clear() { ended = true; computers.end(); await keep.clear(); keep.close(); },
  };
}
