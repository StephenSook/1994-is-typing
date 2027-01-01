// Runs both typers in one browser page, on the same old program, the same book and the same day. run.mjs calls it.
import { loadChecker, bookSha, type Checker } from '../../apps/web/src/local/checker';
import checkerWasm from '../../apps/web/src/local/checker/web_bg.wasm.pack?url';
import { computers, type Computer, type Computers } from '../../apps/web/src/local/computer';
import { Stop } from '../../apps/web/src/local/driver';
import engine from '../../apps/web/src/local/js-dos/pkg/wdosbox.js?url';
import engineWasm from '../../apps/web/src/local/js-dos/pkg/wdosbox.wasm.pack?url';
import { openKeep } from '../../apps/web/src/local/keep';
import { split } from '../../apps/web/src/local/load';
import type { Files } from '../../apps/web/src/local/pc.worker';
import { runPractice, type Practice } from '../../apps/web/src/local/practice';
import pack from '../../apps/web/src/local/sccv/sccv.pack?url';
import { approve, BOXES } from '../../apps/web/src/local/sccv';
import type { LiveEvent, Vals } from '@1994/contract';
import type { Note, Orders } from './driver';
import { FAULTS, goesFirst, JOBS, TUNING, type Case, type Values } from './jobs';
import { asked, differences, openAgain, outcome, planFor, readBook, shared, strangeFiles, valuesOf, withoutEmptyMarks, type Desk, type Opened } from './judge';
import { PACE, plainKeys, type Pace } from './plain';
import { parting, written } from './trace';

/** The old computers of both sides have this day, so no byte of a book depends on when the test runs. */
const DAY = new Date(2026, 11, 31);
const TODAY = '20261231';

async function unpacked(url: string) {
  const raw = new Uint8Array(await (await fetch(url)).arrayBuffer());
  return new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}
const [wasm, checker, { program, book }] = await Promise.all([
  unpacked(engineWasm).then((b) => WebAssembly.compile(b)), unpacked(checkerWasm).then((b) => WebAssembly.compile(b)).then(loadChecker) as Promise<Checker>, unpacked(pack).then(split),
]);
const make = (): Computers => {
  const own = computers({ engine: new URL(engine, document.baseURI).href, wasm });
  return { end: () => own.end(), cut: () => own.cut(), make: (seen) => { const pc = own.make(seen); return { ...pc, start: (files) => pc.start(files, DAY) }; } };
};
const quiet = { frame: () => undefined, tell: () => undefined };
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });

// ---------- the line to the workers ----------
const line = new BroadcastChannel('twin');
let orders: Orders = {};
let notes: Note[] = [];
let onPower: () => void = () => undefined;
line.onmessage = ({ data }: MessageEvent<Note>) => {
  notes.push(data);
  // What goes wrong goes wrong once. A second try finds a healthy computer.
  if (data.t === 'begin') { line.postMessage(orders); orders = {}; }
  if (data.t === 'power') onPower();
};

/** Takes the book out. A program that changed itself, or a new file, is a fault of the harness and stops everything. */
async function take(pc: Computer): Promise<Files> {
  const found = new Map(await pc.files());
  for (const [name, bytes] of program) {
    if (found.get(name)?.join() !== bytes.join()) throw new Error(`${name} changed`);
    found.delete(name);
  }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1));
}
const nextNumber = (files: Files) => Math.max(0, ...checker.rows(files).map((r) => Number(r.key))) + 1;

interface Side {
  /** Types one entry. `done`: does this side say that it is done? */
  enter(values: Values, extra?: Orders, id?: string): Promise<{ done: boolean; said: string }>;
  /** The sender got no reply. It starts again and sends the same entry. */
  again(values: Values): Promise<{ done: boolean; said: string }>;
  files(): Promise<Files>;
  /** What the side found at the old computer and keeps beside its book, while it asks a person. */
  apart(): Files | undefined;
  end(): Promise<void>;
}

/** Our product: the code of the practice copy, as it ships. Only the day of the old computer is fixed. */
async function openOurs(start: Files): Promise<Side> {
  let events: LiveEvent[] = [];
  let practice: Practice;
  let last = '';
  const open = async () => {
    events = [];
    practice = await runPractice({ keep: await openKeep(), checker, computers: make(), program, book: start }, { onEvent: (e) => { events.push(e); } });
  };
  const old = await openKeep();
  await old.clear();
  old.close();
  await open();
  const side: Side = {
    async enter(values, extra = {}, id = crypto.randomUUID()) {
      last = id;
      orders = extra;
      onPower = () => { void practice.cut(); };
      const answer = await practice.save(values, id);
      if (answer.problem) return { done: false, said: `Not sent. ${answer.problem.key}: ${answer.problem.code}` };
      for (const end = performance.now() + 120000; performance.now() < end; await wait(10)) {
        if (practice.stored().has(id)) return { done: true, said: 'Saved in this browser' };
        const state = events.findLast((e) => e.t === 'job' && e.id === id);
        if (state?.t === 'job' && (state.state === 'refused' || state.state === 'set_aside' || state.state === 'conflict' || state.state === 'unsure')) return { done: false, said: `Not saved. ${state.state}: ${state.reason ?? ''}` };
      }
      return { done: false, said: 'no answer in 2 minutes' };
    },
    async again(values) { practice.close(); await open(); return side.enter(values, {}, last); },
    files: async () => practice.files().sort(([a], [b]) => (a < b ? -1 : 1)),
    apart: () => {
      const found = practice.question()?.files;
      return found?.filter(([name]) => !program.some(([own]) => own === name)).sort(([a], [b]) => (a < b ? -1 : 1));
    },
    end: () => practice.clear(),
  };
  return side;
}

/** The plain typer. It gets the customer number with the job, as one more word of the list it types from. */
async function openPlain(start: Files, pace: Pace): Promise<Side> {
  const all = make();
  let pc = all.make(quiet);
  await pc.start([...program, ...start], DAY);
  let number = nextNumber(start) - 1;
  const type = async (values: Values, extra: Orders) => {
    orders = { ...extra, keys: plainKeys(number, values, BOXES, checker.encode, pace) };
    onPower = () => undefined;
    try { await pc.type(planFor(checker, '1', valuesOf(checker.rows(start)[0]!), 0)); } catch (error) {
      if (!(error instanceof Stop) || error.reason !== 'the power went') throw error;
      // The computer starts again with what its disk holds, and a person starts the typer again from the top.
      const disk = await take(pc);
      pc.end();
      pc = all.make(quiet);
      await pc.start([...program, ...disk], DAY);
      orders = { keys: plainKeys(number, values, BOXES, checker.encode, pace) };
      await pc.type(planFor(checker, '1', valuesOf(checker.rows(start)[0]!), 0));
    }
    await wait(1000); // so that a slow last write is not held against it
    return { done: true, said: 'The last key is pressed. It has no way to know more' };
  };
  return {
    enter: (values, extra = {}) => { number++; return type(values, extra); },
    again: (values) => type(values, {}),
    files: () => take(pc),
    apart: () => undefined,
    end: async () => { all.end(); },
  };
}

const openSide = (who: 'plain' | 'ours', start: Files, pace = PACE) => (who === 'ours' ? openOurs(start) : openPlain(start, pace));

/** Opens these customers again in a fresh old computer with this book. Nothing may change by that. */
async function reopen(files: Files, wants: { number: string; want: Vals }[]) {
  const all = make();
  const out: Opened[] = [];
  let pc: Computer | undefined;
  for (const { number, want } of wants) {
    if (!pc) { pc = all.make(quiet); await pc.start([...program, ...files], DAY); }
    const seen = await openAgain(checker, pc, number, want);
    out.push(seen);
    if (seen.why) { pc.end(); pc = undefined; }
  }
  const same = !pc || (await bookSha(await take(pc))) === (await bookSha(files));
  all.end();
  return { opened: out, same };
}
const wanted = (values: Values) => approve(values).values;
const screen = (cells: number[]) => Array.from({ length: 25 }, (_, r) => checker.decode(Uint8Array.from(cells.slice(r * 80, r * 80 + 80), (b) => (b < 32 ? 32 : b))).trimEnd());

/** Part 1. All 20 jobs, one after another. Each side has its own growing book. Both type a job before the next one begins, and who is first changes. */
async function round(jobs: readonly Values[], number: number, pace = PACE, who: readonly ('plain' | 'ours')[] = ['plain', 'ours']) {
  const books: Record<string, Files[]> = {};
  const sides: Record<string, unknown> = {};
  const open = await Promise.all(who.map(async (name) => ({ name, started: performance.now(), side: await openSide(name, book, pace), list: [] as Files[], runs: [] as object[], before: book, ms: 0 })));
  const first: string[] = [];
  for (const [i, values] of jobs.entries()) {
    const turn = goesFirst(number + i + 1).flatMap((name) => open.filter((o) => o.name === name));
    first.push(turn[0]!.name);
    for (const own of turn) {
      const started = performance.now();
      const { side, before, list, runs } = own;
      notes = [];
      const answer = await side.enter(values);
      const after = await side.files();
      const want = wanted(values)!;
      const seen = readBook(checker.rows(before), checker.rows(after), [want], TODAY);
      // Also a job that is not done may not touch another file.
      const read = { ...seen, wrong: [...seen.wrong, ...strangeFiles(before, after)] };
      const { opened, same } = read.numbers[0] ? await reopen(after, [{ number: read.numbers[0], want }]) : { opened: [], same: true };
      const check = await shared(checker, before, after, want, opened[0], TODAY);
      const good = outcome(read, [answer.done]);
      runs.push({
        job: i + 1, outcome: good === 'right' && !(opened[0]?.same && same && check === 'accepted') ? 'got through' : good,
        ...answer, wrong: read.wrong, checker: check, number: read.numbers[0] ?? null, opened: opened[0] ?? null, book: await bookSha(after), keys: notes.filter((n) => n.t === 'key').length, dropped: notes.filter((n) => n.t === 'dropped').length, tries: notes.filter((n) => n.t === 'begin').length,
      });
      list.push(after);
      own.before = after;
      own.ms += performance.now() - started;
    }
  }
  for (const { name, side, before, list, runs, ms } of open) {
    await side.end();
    // At the end every customer of the book is opened once more, the 22 old ones too.
    const rows = checker.rows(before);
    const all = await reopen(before, rows.map((r) => ({ number: r.key, want: valuesOf(r) })));
    books[name] = list;
    sides[name] = { runs, ms: Math.round(ms), openedAtTheEnd: { customers: rows.length, same: all.opened.filter((o) => o.same).length, bookUntouched: all.same } };
  }
  const between = who.length === 2 ? jobs.map((_, i) => [books.plain![i]!, books.ours![i]!] as const) : [];
  return { first, sides, between: between.map(([a, b]) => {
    const other = differences(withoutEmptyMarks(a), withoutEmptyMarks(b));
    return { pieces: differences(a, b).length, other: other.length, first: other.slice(0, 6) };
  }) };
}

/** The side asks a person about the files that it keeps apart. `bad`: what is wrong in its own book besides the customers. */
async function askedAbout(files: Files, apart: Files, entries: Vals[], done: boolean[], desk: Desk, bad: string[]) {
  const shop = readBook(checker.rows(book), checker.rows(files), entries, TODAY);
  const there = readBook(checker.rows(book), checker.rows(apart), entries, TODAY, desk);
  const again = await reopen(apart, checker.rows(apart).map((r) => ({ number: r.key, want: valuesOf(r) })));
  const strange = [...strangeFiles(book, apart), ...again.opened.filter((o) => !o.same).map((o) => `customer ${o.number} does not open as the file says`)];
  const wrong = [...there.wrong, ...strange];
  return { outcome: asked({ found: shop.found, wrong: [...shop.wrong, ...bad] }, { found: there.found, wrong }, done), found: there.found, wrong, book: await bookSha(apart) };
}

/** Part 2. One planted fault, on a fresh book, for one side. */
async function one(c: Case, who: 'plain' | 'ours') {
  const side = await openSide(who, book);
  const done: boolean[] = [];
  const said: string[] = [];
  const wants: Values[] = [];
  let deskPlan: Orders = {};
  const desk: Desk = {};
  if (c.first) { const a = await side.enter(c.first); wants.push(c.first); done.push(a.done); said.push(a.said); }
  notes = [];
  if (c.plant?.t === 'desk') {
    if ('add' in c.plant) {
      desk.add = wanted(c.plant.add)!;
      deskPlan = { desk: { plan: planFor(checker, String(nextNumber(book)), desk.add, 0) } };
    } else {
      desk.change = { number: String(c.plant.number), phone: `(${c.plant.phone.slice(0, 4)})${c.plant.phone.slice(4, 7)}-${c.plant.phone.slice(7)}` };
      deskPlan = { desk: { number: desk.change.number, phone: c.plant.phone } };
    }
  } else if (c.plant) deskPlan = { plant: c.plant };
  let answer = await side.enter(c.job, deskPlan);
  said.push(answer.said);
  if (c.again) { answer = await side.again(c.job); said.push(answer.said); }
  wants.push(c.job);
  done.push(answer.done);
  const files = await side.files();
  const apart = answer.done ? undefined : side.apart();
  await side.end();
  const rows = checker.rows(files);
  // An entry that does not fit cannot be right, so nothing in the book can match it.
  const entries = wants.map((w) => wanted(w) ?? { ...wanted({ ...w, name: 'X' })!, name: w.name });
  const read = readBook(checker.rows(book), rows, entries, TODAY, desk);
  const { opened } = await reopen(files, rows.map((r) => ({ number: r.key, want: valuesOf(r) })));
  const isNew = (o: Opened) => !checker.rows(book).some((r) => r.key === o.number && JSON.stringify(valuesOf(r)) === JSON.stringify(o.shown));
  const bad = [...strangeFiles(book, files), ...opened.filter((o) => !o.same).map((o) => `customer ${o.number} does not open as the file says${o.why ? `: ${o.why}` : ''}`)];
  // The side asks a person. Then the work of the desk must be in what it keeps apart, and its own book must be as before.
  let asks;
  if (apart) asks = await askedAbout(files, apart, entries, done, desk, bad);
  const end = notes.findLast((n) => n.t === 'end');
  const deskDone = notes.find((n) => n.t === 'desk done');
  return {
    outcome: asks?.outcome ?? outcome({ found: read.found, wrong: [...read.wrong, ...bad] }, done), ...(asks && { apart: asks }), said, wrong: [...read.wrong, ...bad], found: read.found, book: await bookSha(files),
    planted: notes.filter((n) => n.t === 'planted').length + (deskDone ? 1 : 0), dropped: notes.filter((n) => n.t === 'dropped').length, tries: notes.filter((n) => n.t === 'begin').length,
    opened: opened.length, changedOrNew: opened.filter(isNew), keys: written(notes), how: notes.flatMap((n) => (n.t === 'end' ? [n.how] : [])),
    lastScreen: end?.t === 'end' ? screen(end.screen) : null, deskScreen: deskDone?.t === 'desk done' ? screen(deskDone.screen) : null, raw: [...notes],
  };
}
async function fault(c: Case) {
  const [first, second] = goesFirst(FAULTS.flatMap((f) => f.cases).findIndex((x) => x.id === c.id) + 1);
  const a = await one(c, first);
  const b = await one(c, second);
  const [plain, ours] = first === 'plain' ? [a, b] : [b, a];
  const part = parting(plain.raw, ours.raw);
  const small = ({ raw: _raw, ...rest }: Awaited<ReturnType<typeof one>>) => rest;
  return { id: c.id, what: c.what, first, plain: small(plain), ours: small(ours), parting: part };
}

/** Shows that the judge can say no: a right book, and the same book with one thing wrong each time. */
async function controls() {
  const side = await openOurs(book);
  const values = JOBS[0]!;
  await side.enter(values);
  const good = await side.files();
  await side.end();
  const want = wanted(values)!;
  const file = 'CVBCLIEN.DBF';
  const bend = (name: string, at: (b: Uint8Array) => number) => good.map(([n, b]) => { const c = b.slice(); if (n === name) c[at(c)]! ^= 1; return [n, c] as [string, Uint8Array]; });
  const size = (b: Uint8Array) => b[10]! | (b[11]! << 8);
  const head = (b: Uint8Array) => b[8]! | (b[9]! << 8);
  const say = async (files: Files, done = true) => {
    const read = readBook(checker.rows(book), checker.rows(files), [want], TODAY);
    const { opened } = read.numbers[0] ? await reopen(files, [{ number: read.numbers[0], want }]) : { opened: [] };
    return { outcome: outcome({ ...read, wrong: [...read.wrong, ...strangeFiles(book, files)] }, [done]), checker: await shared(checker, book, files, want, opened[0], TODAY) };
  };
  // As if somebody at the desk had typed this customer, and ours then asks a person about another job.
  const ask = async (apart: Files) => {
    const { opened } = await reopen(apart, [{ number: String(nextNumber(book)), want }]);
    return { outcome: (await askedAbout(book, apart, [wanted(JOBS[1]!)!], [false], { add: want }, [])).outcome, checker: await shared(checker, book, apart, want, opened[0], TODAY) };
  };
  return {
    'the right book': await say(good),
    'the right book, but the side says not done': await say(good, false),
    'the old book, and the side says done': await say(book),
    'one letter of the new customer is wrong': await say(bend(file, (b) => head(b) + 22 * size(b) + 14)),
    'one letter of old customer 3 is wrong': await say(bend(file, (b) => head(b) + 2 * size(b) + 14)),
    'one byte of the parts file is wrong': await say(bend('CVBPECAS.DBF', (b) => b.length - 2)),
    'it asks a person, and the work of the desk is kept apart': await ask(good),
    'it asks a person, and the work of the desk is not in what it kept': await ask(book),
    'it asks a person, and old customer 3 is wrong in what it kept': await ask(bend(file, (b) => head(b) + 2 * size(b) + 14)),
  };
}

const hash = async (bytes: Uint8Array) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>)), (b) => b.toString(16).padStart(2, '0')).join('');
Object.assign(window, { twin: {
  round: (number: number) => round(JOBS, number), controls, fault: (id: string) => fault(FAULTS.flatMap((f) => f.cases).find((c) => c.id === id)!),
  tune: (pace: Pace) => round(TUNING, 1, pace, ['plain']),
  tryRound: (number: number) => round(TUNING, number),
  // The same plants with tuning entries, to see that the harness works. Not a result.
  trial: (id: string) => {
    const c = FAULTS.flatMap((f) => f.cases).find((x) => x.id === id)!;
    const n = Number(id.at(-1)) - 1;
    const old = id === 'same-1' ? 'SAMPLE, BRUNO BANANEIRA' : id === 'same-3' ? 'SAMPLE, KATIA KIWIZEIRO' : TUNING[n]!.name;
    const name = id.startsWith('long') ? `${TUNING[n]!.name} COM UM NOME BEM COMPRIDO` : old;
    return fault({ ...c, job: { ...TUNING[n]!, name }, ...(c.first && { first: { ...TUNING[n]!, phone: '0019 555-0129' } }) });
  },
  about: async () => ({
    book: await bookSha(book), pace: PACE, day: TODAY, customers: checker.rows(book).length,
    files: await Promise.all([...program, ...book].map(async ([name, b]) => ({ name, bytes: b.length, sha256: await hash(b) }))),
  }),
} });
document.title = 'ready';
