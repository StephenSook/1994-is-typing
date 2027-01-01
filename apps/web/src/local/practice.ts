// The practice copy. It runs the real program in this browser and gives the page the same messages as the cloud.
// One entry: type it, let the program close its files, take them out, open them again in a second old computer,
// read the record there, check both books, and only then keep the book and its receipt in one step.
import type { JobInSnapshot, LiveEvent, Power, PracticeJob, ReceiptDraft, ReceiptView, Vals } from '@1994/contract';
import { bookSha, hex, Refusal, seenHash, type BookRow, type Checker } from './checker';
import type { Computer, Computers, Seen } from './computer';
import { Stop, type Plan, type Shown } from './driver';
import { KeepError, type Entry, type Head, type Keep, type Shop } from './keep';
import type { Files } from './pc.worker';
import { approve, BOXES, columnFor, keysFor, map, plain, readBox, readColumn, shownFor, type Approved } from './sccv';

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
  onGone?(): void;
  /** Milliseconds between two letters. 0 is as fast as the program takes them. */
  pace?: number;
  /** Milliseconds that the old computer stays off after a cut, so a person sees that it is off. */
  dark?: number;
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
/** Somebody else worked at the old computer, and a person has to look. conflict = nothing of this entry is in the book. unsure = it can be in there. */
class Theirs extends Error {
  constructor(readonly state: 'conflict' | 'unsure') { super('somebody else worked at the old computer'); }
}
export type SaveAnswer = { id: string; problem?: undefined } | { id?: undefined; problem: NonNullable<Approved['problem']> };
export interface Practice {
  shopId: string;
  /** The entries that are kept in this browser with their receipt. The words "Saved in this browser" need this. */
  stored(): ReadonlySet<string>;
  /** Takes the values of the form. The entry is kept in the browser first, so a cut only makes it wait. */
  save(values: Vals, id?: string): Promise<SaveAnswer>;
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
  /** Empties this browser of the practice copy and ends it. */
  clear(): Promise<void>;
  close(): void;
}

const DEVICE = 'This browser';
const MAX_TRIES = 2;
const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const digits = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const EMPTY: Vals = Object.fromEntries(BOXES.map((b) => [b.key, '']));
/** An empty box with a pattern shows its marks. In the file it is nothing at all when a person only pressed Enter there. */
const bare = (box: (typeof BOXES)[number], text: string) => (box.pattern && !box.kind && !plain(text) ? '' : text);
const valuesOf = (row: BookRow): Vals => Object.fromEntries(BOXES.map((b) => [b.key, readColumn(b, row.values[b.column]!)]));
/** The numbers of the customers that are not the same in both books, or are in only one of them. */
function changedRows(a: BookRow[], b: BookRow[]): string[] {
  const [x, y] = [a, b].map((rows) => new Map(rows.map((r) => [JSON.stringify([r.number, r.key, r.values, r.bytes]), r.key]))) as [Map<string, string>, Map<string, string>];
  return [...new Set([...[...x].filter(([row]) => !y.has(row)), ...[...y].filter(([row]) => !x.has(row))].map(([, key]) => key))];
}

export async function runPractice(parts: Parts, { onEvent, onGone, pace = 25, dark = 1500 }: Options): Promise<Practice> {
  const { keep, checker, computers, program, book } = parts;
  let shop: Shop;
  let line: Entry[];
  let head: Head;
  try {
    shop = await keep.shop({ shopId: crypto.randomUUID(), deviceId: crypto.randomUUID() });
    const kept = await keep.load();
    line = kept.line;
    head = kept.head ?? { rev: 0, sha: await bookSha(book), files: book };
  } catch (error) { throw error instanceof KeepError ? new PracticeError(error.why === 'full' ? 'full' : 'closed') : error; }
  // The kept book must be byte for byte what was kept. We never type into another one.
  if ((await bookSha(head.files)) !== head.sha) throw new PracticeError('damaged');
  checker.rows(head.files);

  let ended = false;
  let seq = 0;
  let eventNo = 0;
  let working: Promise<void> | undefined;
  let power: Power = 'on';
  let cuts = 0;
  let desk: { computer: Computer; sha: string } | undefined; // the computer that stands on the desk, and the book that it was given
  /** What somebody else typed at the old computer and is not kept yet, the book that it was typed into, and the entry that can be in it too.
   *  While there is such work nothing is typed, because every other book that we have is older. */
  let theirs: { files: Files; from: string; mixed?: string } | undefined;
  const emit = (body: Body<LiveEvent>) => { if (!ended) onEvent({ ...body, shopId: shop.shopId, fence: 1, seq: ++seq } as LiveEvent); };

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
  const tellJob = (e: Entry) => { emit({ t: 'job', headRev: head.rev, ...e.view } as Body<LiveEvent>); };

  function look() {
    for (const e of line.filter(active)) if (e.view.state === 'waiting') e.view.queuePosition = place(e);
    eventNo = Math.max(eventNo, line.reduce((n, e) => n + e.view.stateVersion, 0));
    emit({ t: 'snapshot', headRev: head.rev, eventNo, power, paused: false, jobs: line.map((e) => e.view) });
    wholeScreen();
    emit({ t: 'keyboard', holder: 'driver', mine: false });
  }

  // ---------- the old computers ----------
  async function computer(files: Files) {
    const pc = computers.make({ frame: onFrame, tell: (step) => { listen.tell(step); }, book: (all) => { listen.book(all); } });
    await pc.start([...program, ...files], new Date());
    return pc;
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
  const take = async (pc: Computer, parent: Files) => sameFiles(bookOn(await pc.files()), parent);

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

  /** Does the old program show these customers as the file has them, and none under a number that is gone? */
  async function shows(pc: Computer, rows: BookRow[], keys: string[]) {
    for (const key of keys) {
      const row = rows.find((r) => r.key === key);
      const shown = await pc.open(planFor(key, EMPTY));
      if (!row || !shown) { if (row || shown) return false; continue; }
      const inFile = valuesOf(row);
      if (BOXES.some((box, i) => bare(box, readBox(box, checker.decode(shown.boxes[i]!))) !== bare(box, inFile[box.key]!))) return false;
    }
    return true;
  }

  /** Keeps what somebody else typed, as the cloud does: as a job of its own, with its own revision and receipt, in front of the entry that
   *  waits. A second old computer must show every customer that changed as the file has it. */
  async function keepTheirs(id: string, before: number) {
    const { files, from, mixed } = theirs!;
    const stop = new Theirs(mixed === id ? 'unsure' : 'conflict');
    // Another tab went on from the same book, and two books cannot be made into one.
    if (from !== head.sha) throw stop;
    const started = performance.now();
    const parent = head;
    let pc: Computer | undefined;
    try {
      const rows = checker.rows(files);
      const changed = changedRows(checker.rows(parent.files), rows);
      drop();
      powered(before);
      pc = await computer(files);
      if (!(await shows(pc, rows, changed))) throw new Refusal('screen', map.file, 'the old screen shows something else than the file');
      const sha = await bookSha(files);
      if ((await bookSha(await take(pc, files))) !== sha) throw new Refusal('files', map.file, 'the files changed while we only looked');
      const rev = parent.rev + 1;
      const own = crypto.randomUUID();
      const receipt: ReceiptView = { jobId: own, place: 'practice', kind: 'desk', rev, device: DEVICE, file: map.file, ms: Math.round(performance.now() - started), fields: [], hidden: false };
      const job: PracticeJob = { id: own, ...shop, placeVersion: 1, place: 'practice', kind: 'desk', sessionId: shop.deviceId };
      const entry: Entry = { n: (line.at(-1)?.n ?? 0) + 1, job, tries: 0, view: { id: own, kind: 'desk', state: 'saved', stateVersion: 1, receipt } };
      powered(before);
      await keep.save({ rev, sha, files }, entry, parent);
      head = { rev, sha, files };
      theirs = undefined;
      line.push(entry);
      changedBytes(parent.files, files);
      for (const key of changed) {
        const row = rows.find((r) => r.key === key);
        const values = row && valuesOf(row);
        const about = { t: 'record', rev, formId: map.formId, key, rowVersion: rev } as const;
        emit(values ? { ...about, op: 'upsert', hash: await seenHash(values), values } : { ...about, op: 'delete' });
      }
      tellJob(entry);
      if (cuts === before) { desk = { computer: pc, sha }; pc = undefined; }
    } catch (error) {
      powered(before);
      if (error instanceof KeepError && stop.state === 'conflict') throw error;
      console.warn('The work at the old computer is not kept yet.', error);
      throw stop;
    } finally { pc?.end(); }
    // No screen of ours shows the other files of the shop, so there a person has to say that it goes on.
    const others = (book: Files) => JSON.stringify(book.filter(([name]) => name !== map.file && !allowed.has(name)).map(([name, bytes]) => [name, hex(bytes)]).sort());
    if (stop.state === 'conflict' && others(files) === others(parent.files)) return;
    await desk?.computer.rest().catch(() => { drop(); });
    throw stop;
  }

  /** The work of somebody else in the computer that typed our entry, if there is any. `first` is its book in the moment before our first key. */
  async function workIn(pc: Computer, first: Files, typed: Files, parent: Head, number: string): Promise<typeof theirs> {
    // Nothing of ours was typed before our first key. So what had changed until then is somebody else's.
    if ((await bookSha(first)) !== parent.sha) return { files: first, from: parent.sha };
    // After it only the customer with our number can be ours. A file that says more than the old screen shows came out wrong, and is nobody's work.
    const rows = checker.rows(typed);
    const others = changedRows(checker.rows(parent.files), rows).filter((key) => key !== number);
    return others.length && (await shows(pc, rows, others).catch(() => true)) ? { files: typed, from: parent.sha } : undefined;
  }

  /** Every new step asks this first. So nothing goes on in secret after the plug was pulled. */
  const powered = (since: number) => { if (cuts !== since) throw new Stop('stopped', 'the power was cut'); };

  async function run(entry: Entry) {
    const job = entry.job as Extract<PracticeJob, { kind: 'add' }>;
    const before = cuts;
    entry.tries++;
    const hand = hands.get(job.id);
    hands.delete(job.id);
    let said: ReturnType<typeof draftFor> | undefined;
    step(entry, { state: 'typing' });
    let pc: Computer | undefined;
    let second: Computer | undefined;
    try {
      await keep.put(entry); // so a page that closes now knows it was tried
      tellJob(entry);
      const tell = (s: { key: string; phase: 'started' | 'matched' | 'failed' } | { step: 'checking' }) => {
        if ('key' in s) emit({ t: 'box', jobId: job.id, key: s.key, phase: s.phase });
        else { step(entry, { state: 'checking' }); tellJob(entry); }
      };
      powered(before);
      if (desk && desk.sha !== head.sha) {
        // Another tab went on. Before this computer goes, we look whether somebody worked at it.
        const old = desk;
        desk = undefined;
        const left = await old.computer.files().then(bookOn).catch(() => undefined);
        old.computer.end();
        if (left && (await bookSha(left)) !== old.sha) theirs = { files: left, from: old.sha };
      }
      if (theirs) await keepTheirs(job.id, before);
      powered(before);
      const parent = head;
      const number = String(Math.max(0, ...checker.rows(parent.files).map((r) => Number(r.key))) + 1);
      const plan = planFor(number, job.values);
      const started = performance.now();
      const disk: { first?: Files } = {};
      listen = { tell, book: (all) => { disk.first = all; } };
      pc = desk?.computer ?? await computer(parent.files);
      desk = undefined;
      let stopped: unknown;
      try { await pc.type(plan); } catch (error) { stopped = error; }
      powered(before);
      let typed: Files;
      let first: Files;
      try {
        typed = bookOn(await pc.files());
        // It did not even come to the menu, so nothing in this book is ours.
        first = disk.first ? bookOn(disk.first) : stopped ? typed : parent.files;
        theirs = await workIn(pc, first, typed, parent, number);
      } catch (error) { throw stopped ?? error; }
      if (theirs && theirs.files !== first) {
        // Both typed at the same time. When our save key was pressed, our entry can be in that book too.
        if (entry.view.state === 'checking') theirs.mixed = job.id;
        pc.end();
        pc = undefined;
        await keepTheirs(job.id, before);
        throw new Theirs('conflict');
      }
      // The next turn of this entry keeps that work first, and types into the book that it gives.
      if (theirs) throw new Stop('stopped', 'somebody worked at the old computer');
      if (stopped) throw stopped;
      const clean = sameFiles(typed, parent.files);
      const files = hand ? hand.touch(clean) : clean;
      pc.end();
      pc = undefined;
      powered(before);
      second = await computer(files);
      const shown = await second.open(plan);
      const again = await take(second, files);
      const sha = await bookSha(files);
      if ((await bookSha(again)) !== sha) throw new Refusal('files', map.file, 'the files changed while we only looked');
      said = draftFor(job, parent, files, sha, shown, Math.round(performance.now() - started));
      const { draft, own } = said;
      const strange = draft.otherFilesChanged.find((name) => !allowed.has(name));
      if (strange) throw new Refusal('files', strange, 'this file must not change');
      const verdict = checker.check({ job, map, parentRev: parent.rev, parentSha: parent.sha, draft }, parent.files, files);
      if (own) throw own;
      if (verdict.sha !== sha) throw new Refusal('sha', map.file, 'the checker counted another book');

      const rev = parent.rev + 1;
      const saved: Entry = { ...entry, view: { ...entry.view } };
      step(saved, { state: 'saved', receipt: view(verdict.receipt as Extract<ReceiptDraft, { kind: 'add' }>, rev) });
      const nextHead = { rev, sha, files };
      powered(before);
      await keep.save(nextHead, saved, parent);
      // From here on it is true: the browser has finished writing both.
      line[line.indexOf(entry)] = saved;
      head = nextHead;
      changedBytes(parent.files, files);
      const { values } = job;
      emit({ t: 'record', op: 'upsert', rev, formId: map.formId, key: verdict.receipt.kind === 'add' ? verdict.receipt.fileRowKey : '', rowVersion: 1, hash: await seenHash(values), values });
      tellJob(saved);
      hand?.kept();
      // Cut in this last moment: the entry is kept, and only its computer is gone.
      if (cuts !== before) return;
      // The second computer already holds the new book, so it stays on the desk for the next entry.
      desk = { computer: second, sha };
      second = undefined;
      await desk.computer.rest().catch(() => { drop(); });
    } catch (error) {
      if (!ended) hand?.stopped({ error, cut: cuts !== before, ...said });
      await failed(entry, error, cuts !== before || !!hand || !!theirs);
    } finally {
      if (pc) pc.end();
      if (second) second.end();
    }
  }
  let listen: Pick<Seen, 'tell' | 'book'> = { tell: () => undefined, book: () => undefined };
  const drop = () => { if (desk) desk.computer.end(); desk = undefined; };

  /** Another page was faster. What it kept is what is true, so this page takes it over and goes on from there. */
  async function takeOver() {
    const kept = await keep.load();
    for (const e of kept.line) {
      const mine = line.find((x) => x.view.id === e.view.id)?.view;
      // The page has already heard of a higher number, and would not believe a lower one.
      if (mine && mine.state !== e.view.state && mine.stateVersion >= e.view.stateVersion) e.view = { ...e.view, stateVersion: mine.stateVersion + 1 };
    }
    line = kept.line;
    head = kept.head ?? head;
    look();
  }
  const moved = (error: unknown) => error instanceof KeepError && error.why === 'moved';
  /** True when the book was thrown away. Then this page has nothing more to say about it. */
  const gone = (error: unknown) => {
    if (!(error instanceof KeepError) || error.why !== 'gone') return false;
    if (!ended) { close(); onGone?.(); }
    return true;
  };

  async function failed(entry: Entry, error: unknown, inTheWay: boolean) {
    if (ended) return;
    if (moved(error)) {
      try { return await takeOver(); } catch (closed) { error = closed; }
    }
    if (gone(error)) return;
    if (error instanceof Theirs) step(entry, { state: error.state, reason: 'somebody_else' });
    else if (error instanceof KeepError) step(entry, { state: 'set_aside', reason: error.why === 'full' ? 'storage_full' : `storage_${error.why}` });
    else if (error instanceof Stop && error.how === 'refused') step(entry, { state: 'refused', reason: error.reason });
    // A person who pulls the plug, changes the files or works at the old computer takes no try away from the entry.
    else if (inTheWay) { entry.tries--; step(entry, { state: 'waiting' }); }
    else if (entry.tries < MAX_TRIES) { console.warn('The practice copy tries again.', error); step(entry, { state: 'waiting' }); }
    else step(entry, { state: 'set_aside', reason: error instanceof Error ? error.message : String(error) });
    if (entry.view.state === 'waiting') entry.view.queuePosition = place(entry);
    // If even this cannot be kept, the entry is still in the line there and is tried again next time.
    try { await keep.put(entry); } catch (why) {
      if (gone(why)) return;
      if (moved(why)) return takeOver().catch((closed: unknown) => { if (!gone(closed)) tellJob(entry); });
    }
    tellJob(entry);
  }

  const view = (r: Extract<ReceiptDraft, { kind: 'add' }>, rev: number): ReceiptView => ({
    jobId: r.jobId, place: 'practice', kind: 'add', rev, device: DEVICE, file: r.file, rowsBefore: r.rowsBefore, rowsAfter: r.rowsAfter, ms: r.ms,
    fields: BOXES.map(({ key }) => ({ key, asked: r.asked[key], shown: r.screenReadback[key], found: r.found[key] })), hidden: false,
  });

  /** The bytes of the customer file that are new, in pieces. Two pieces with fewer than 8 old bytes between them are one. */
  function changedBytes(before: Files, after: Files) {
    const [a, b] = [before, after].map((f) => f.find(([name]) => name === map.file)![1]) as [Uint8Array, Uint8Array];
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

  function work() {
    if (power !== 'on') return;
    working ??= (async () => {
      for (let e = next(); e && !ended && power === 'on'; e = next()) {
        await run(e);
        line.filter(active).forEach((w) => { if (w.view.state === 'waiting') { step(w, { state: 'waiting', queuePosition: place(w) }); tellJob(w); } });
      }
    })().finally(() => { working = undefined; });
    // An entry that came in the last moment starts the line again.
    void working.then(() => { if (next() && !ended) work(); }, (error: unknown) => { console.error(error); });
  }

  const say = (to: Power) => { power = to; look(); };
  async function cut() {
    if (power !== 'on' || ended) return;
    cuts++;
    desk = undefined;
    picture = undefined;
    computers.end();
    say('stopped');
    // The entry that was in it goes back to the line before anything starts again.
    await working?.catch(() => {});
    await new Promise((done) => { setTimeout(done, dark); });
    if (ended) return;
    say('starting');
    let pc: Computer | undefined;
    // The new worker reads the engine again. Without a network that can fail, so it goes on trying and the page goes on saying "starting".
    while (!pc && !ended) pc = await computer(head.files).catch((error: unknown) => { console.warn('The practice copy did not start again.', error); return new Promise<undefined>((done) => { setTimeout(done, 3000); }); });
    if (!pc || ended) return pc?.end();
    desk = { computer: pc, sha: head.sha };
    // An entry that comes while it goes to rest waits for "on".
    if (!next()) await pc.rest();
    say('on');
    work();
  }

  const close = () => {
    ended = true;
    computers.end();
    keep.close();
  };

  // An entry that was cut is typed again from the old book, because nothing of it was kept.
  for (const e of line.filter(active)) {
    if (e.tries >= MAX_TRIES) step(e, { state: 'set_aside', reason: 'cut twice' });
    else step(e, { state: 'waiting' });
  }
  look();
  try {
    const pc = await computer(head.files);
    desk = { computer: pc, sha: head.sha };
    if (!next()) await pc.rest();
  } catch (error) { close(); throw error; }
  if (next()) work();

  return {
    shopId: shop.shopId, look, close, cut,
    meddle: (id, hand) => { hands.set(id, hand); },
    check: () => (ended ? Promise.resolve() : keep.here()).catch((error: unknown) => { if (!gone(error)) console.warn(error); }),
    stored: () => new Set(line.filter((e) => e.view.state === 'saved').map((e) => e.view.id)),
    records: () => checker.rows(head.files).map((r) => ({ key: r.key, values: valuesOf(r) })),
    files: () => head.files.map(([name, bytes]) => [name, bytes.slice()]),
    async save(values, id = crypto.randomUUID()) {
      const ok = approve(values);
      if (ok.problem) return { problem: ok.problem };
      /** The same tap once more. An entry that a person has to decide about is tried again under its own number, because another page can have saved it meanwhile. */
      const known = () => {
        const old = line.find((e) => e.view.id === id);
        if (!old) return;
        if (old.job.kind !== 'add' || JSON.stringify(old.job.values) !== JSON.stringify(ok.values)) throw new Error('Job number reused with a different body');
        if (['set_aside', 'conflict', 'unsure'].includes(old.view.state)) {
          old.tries = 0;
          step(old, { state: 'waiting' });
          old.view.queuePosition = place(old);
          tellJob(old);
          work();
        }
        return { id };
      };
      const old = known();
      if (old) return old;
      const job: PracticeJob = { id, ...shop, placeVersion: 1, place: 'practice', kind: 'add', formId: map.formId, formVersion: map.version, values: ok.values };
      const entry: Entry = { n: (line.at(-1)?.n ?? 0) + 1, job, tries: 0, view: { id, kind: 'add', state: 'waiting', stateVersion: 1, queuePosition: line.filter(active).length } };
      try { await keep.put(entry); } catch (first) {
        let error = first;
        if (moved(first)) try { await takeOver(); const theirs = known(); if (theirs) return theirs; } catch (closed) { error = closed; }
        if (gone(error)) throw new PracticeError('open_elsewhere');
        throw error instanceof KeepError ? new PracticeError(error.why === 'full' ? 'full' : 'closed') : error;
      }
      line.push(entry);
      tellJob(entry);
      work();
      return { id };
    },
    async clear() { ended = true; computers.end(); await keep.clear(); keep.close(); },
  };
}
