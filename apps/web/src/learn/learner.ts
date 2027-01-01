// The order of the work, as in learn/learn.py: two unchanged copies, one walk, the same record twice, one box at a time, the small print,
// a new start, and the tests that decide. Copies do the work, the Rust rules decide, and this file only passes one to the other.
import type { Form, FormMap, KeyStep, Vals } from '@1994/contract';
import type { Copies } from './copies';
import type { Given, Known, Plan, Setup } from './copy';
import type { Job, Outcome, Results, Stop } from './copy.worker';
import type { Judge } from './judge';
import type { At, Bytes, Column, Files, Frame, Guess, KeyName, Landed, Open, Try, Understood, Verdict } from './rules';

export type Stage = 'same' | 'walk' | 'pair' | 'boxes' | 'more' | 'again' | 'test' | 'unseen';
/** What one copy is busy with. `box` is the one box that is different this time. */
export interface Work { stage: Stage; box?: string; value?: string }
export interface Learning {
  key: string; at: At; label: string; oldLabel: string; first: string;
  column?: string; proof?: 'changed' | 'holds';
}
/** One box that changed alone, and what the file says about it. */
export interface Found { key: string; column: string; word: string; stored: string; bytes: Bytes; type: string }
export type Told =
  | { t: 'stage'; stage: Stage }
  /** A box that the walk found. Nobody knows its place in the file yet. */
  | { t: 'boxes'; boxes: Learning[] }
  /** The record that all others are compared with. */
  | { t: 'record'; file: string; row: number; bytes: Bytes; columns: Column[]; size: number; noise: string[] }
  | { t: 'found'; found: Found }
  | { t: 'columns'; boxes: Learning[]; places: Bytes['columns']; understood: Understood }
  | { t: 'try'; part: Try['part']; ok: boolean; undated?: boolean; unread?: boolean; why?: string; what?: string }
  /** The program asked something that the rules may not answer. This value stays out until a person has said what to do. */
  | { t: 'question'; question: Question }
  | { t: 'end'; verdict: Verdict; form: Form; map: FormMap };
export interface Question { box: string; value: string; text: string; answers: string[] }
export type Tell = (told: Told) => void;

/** The learner ends here, with a reason and sometimes one question for a person. */
export class NotLearned extends Error { constructor(why: string, readonly open: Open[] = []) { super(why); } }

interface Box { key: string; at: At; known: Known; guess: Guess; choices?: string[]; pool?: string[]; column?: string; required: boolean }
interface Ending { end: KeyStep[]; answers: Plan['answers']; leave: KeyStep[] }
interface Kept { name: string; stop?: Stop; shown: Vals; landed: Landed | null; values: Vals }

const LAST_KEYS = ['Enter', 'PageDown', 'F10', 'F2', 'CtrlEnd', 'CtrlW', 'Esc'];
const ESC: KeyStep[] = [{ press: { key: 'Esc' } }, { press: { key: 'Esc' } }];
const ROUNDS = 8;
const press = (step: string): KeyStep['press'] => (step.startsWith('=') ? { text: step.slice(1) } : { key: step as KeyName });
const steps = (keys: string[], waitFor?: string | null): KeyStep[] => keys.map((k, i) => ({ press: press(k), ...(i === 0 && waitFor && { waitFor }) }));
const equal = (a: At, b: At) => a.join() === b.join();
/** Single cells to stretches. */
const runs = (cells: number[]) => [...new Set(cells)].sort((a, b) => a - b).reduce<At[]>((all, i) => {
  const [r, c, last] = [Math.floor(i / 80), i % 80, all.at(-1)];
  if (last && last[0] === r && last[1] + last[2] === c) last[2]++; else all.push([r, c, 1]);
  return all;
}, []);

export class Learner {
  private setup: Setup;
  private menu: KeyStep[] = [];
  private opened!: Frame;
  private form!: Frame;
  private boxes: Box[] = [];
  private kept: At[] = [];
  private between: Plan['answers'] = [];
  private good!: Ending;
  private base: Vals = {};
  private pair!: [Kept, Kept];
  private file = '';
  private columns: Column[] = [];
  private places: Bytes['columns'] = {};
  private keyColumn = '';
  private proven = '';
  private tableProof: 'words' | 'person' = 'person';
  private names: Awaited<ReturnType<Learner['name']>> = [];
  /** Questions that only a person can answer, seen on the way. */
  private asked: Open[] = [];
  /** Tries that wait for an answer of a person. */
  private open: { box: Box; value: string; question: Question }[] = [];
  private folders = 0;
  /** What every copy so far typed, by its places. The last five records may be none of these. */
  private typed: Record<string, string>[] = [];

  constructor(private copies: Copies<Work>, private judge: Judge, private given: Given, private id: { program: string; form: string; name: string }, private tell: Tell) {
    this.setup = { given, idle: [], seed: 1, home: 'book', told: [] };
  }

  async go() {
    await this.unchanged();
    await this.walk();
    await this.twice();
    await this.oneByOne();
    await this.more();
    const built = await this.again();
    return this.test(built);
  }

  private stage(stage: Stage) { this.tell({ t: 'stage', stage }); }
  private keep(files: Files) {
    const name = `copy ${++this.folders}`;
    this.judge.keep(name, files);
    return name;
  }
  private async run<J extends Job>(job: J, work: Work, files?: Files) {
    const out = await this.copies.run(job, this.setup, work, files);
    this.typed.push(out.entered);
    return out;
  }

  // ---- 1. two copies without any change ----
  private async unchanged() {
    this.stage('same');
    const got = await Promise.all([1, 2].map(() => this.run({ op: 'visit' }, { stage: 'same' })));
    const stop = got.find((g) => g.stop)?.stop;
    if (stop) throw new NotLearned(`the way to the form does not work: ${stop.why}`, stop.ask ? [{ about: 'a question on the way to the form', ...stop.ask, settles: ['the form'] }] : []);
    const [a, b] = got.map((g) => g.got!) as [Results['visit'], Results['visit']];
    const differ: number[] = [];
    for (let i = 0; i < 2000; i++) if (a.opened.cells.slice(2 * i, 2 * i + 2) !== b.opened.cells.slice(2 * i, 2 * i + 2)) differ.push(i);
    this.setup.idle = [...new Set([...a.idle, ...b.idle, ...differ])].sort((x, y) => x - y);
    if (this.setup.idle.length > 200) throw new NotLearned('two unchanged copies never showed the same screen');
    this.menu = a.steps;
    this.opened = a.opened;
    const table = await this.judge.ask('letter_table', { folder: 'book', screens: [this.opened.cells] });
    if (table.proven && table.proven !== this.given.table) throw new NotLearned(`the words of the files say ${table.proven}, and a person said ${this.given.table}`);
    if (table.proven) this.tableProof = 'words';
  }

  // ---- 2. from box to box ----
  private async walk() {
    this.stage('walk');
    let learned: { known: Known[]; broke: string[] } = { known: [], broke: [] };
    let why = '';
    for (let n = 0; n < ROUNDS; n++) {
      const plan: Plan = { menu: this.menu, boxes: [], kept: [], endKeys: [], answers: [], leaveKeys: [], opened: this.opened };
      const { got, stop } = await this.run({ op: 'walk', plan, learned }, { stage: 'walk' });
      if (stop?.ask) throw new NotLearned(stop.why, [{ about: 'a question of the program', ...stop.ask, settles: ['how to go on after this question'] }]);
      if (!got) { why = stop!.why; continue; }
      learned = got;
      why = got.end;
      const { trail } = got;
      const boxes = trail.filter((t) => t.kind === 'box');
      if (!['saved', 'back in a box we had'].includes(got.end) && trail.at(-1)?.kind === 'box' && n < ROUNDS - 1 && !got.end.startsWith('the ')) continue;
      if (boxes.length < 2) continue;
      this.form = got.form;
      const known = boxes.flatMap((b) => got.known.find((k) => equal(k.at, b.at!)) ?? []);
      const fill = known.filter((k) => k.whose === 'ours' || k.whose === 'letter' || k.whose === 'borrowed');
      this.kept = known.filter((k) => !fill.includes(k)).map((k) => k.at);
      this.names = await this.name(fill);
      this.boxes = fill.map((k, i) => ({ key: this.names[i]!.key, at: k.at, known: k, guess: k.guess, required: true }));
      const last = trail.findLastIndex((t) => t.kind === 'box');
      this.between = trail.slice(0, last).flatMap((t) => (t.kind !== 'box' && t.keys.length && (t.asks ?? t.words) ? [{ whenShown: (t.asks ?? t.words)!, press: t.keys.map(press) }] : []));
      this.tail(trail.slice(last + 1));
      this.tell({ t: 'boxes', boxes: this.shown() });
      return;
    }
    throw new NotLearned(`no copy came to the end of the form: ${why}`);
  }
  private async name(boxes: Known[]) {
    const typed = boxes.map((b) => b.value.toUpperCase()).filter((v) => v.length > 3);
    const labels = boxes.map((b) => (b.label && !typed.some((v) => b.label!.toUpperCase().includes(v)) ? b.label : null));
    const old = await this.judge.ask('old', { folder: 'book', texts: labels.map((l) => l ?? '') });
    return this.judge.ask('names', { boxes: boxes.map((b, i): [string | null, At] => [old[i] ? null : labels[i]!, b.at]), fixes: [] });
  }
  private shown(): Learning[] {
    return this.boxes.map((b) => {
      const n = this.names.find((x) => equal(x.at, b.at))!;
      return { key: b.key, at: b.at, label: n.label, oldLabel: n.oldLabel, first: b.known.value, column: b.column };
    });
  }
  /** What the program asked after the last box is the first idea for an ending. */
  private asksAtEnd?: Ending;
  private tail(trail: Results['walk']['trail']) {
    const end: KeyStep[] = [];
    const answers: Plan['answers'] = [];
    for (const t of trail) {
      const says = t.kind === 'question' ? t.asks : t.words;
      if (t.kind === 'question' && end.length) answers.push({ whenShown: says!, press: t.keys.map(press) });
      else end.push(...steps(t.keys, says));
    }
    this.asksAtEnd = end.length ? { end, answers, leave: ESC } : undefined;
  }

  // ---- values ----
  private async value(b: Box, seed: number): Promise<string> {
    if (b.choices) return b.choices[seed % b.choices.length]!;
    if (b.pool) return b.pool[seed % b.pool.length]!;
    if (b.known.whose === 'letter' || b.known.whose === 'borrowed') return b.known.value;
    const { mask: _, ...want } = b.guess;
    for (let salt = 0; salt < 40; salt++) {
      let v = (await this.judge.ask('value', { want, seed: seed + 100 * salt, way: Number(b.known.how) })) ?? '';
      if (b.known.capitals) v = v.toUpperCase();
      // A short number that an old record has already would open that record. A box of one or two places is no such key.
      if (b.at[2] <= 2 || !/^\d+$/.test(v) || !(await this.judge.ask('taken', { folder: 'book', value: v }))) return v;
    }
    throw new NotLearned(`no new value for the box ${b.key}`);
  }
  /** Values for one record. With `only`, all boxes keep the values of seed 1 but this one. */
  private async record(seed: number, only?: string): Promise<Vals> {
    return Object.fromEntries(await Promise.all(this.boxes.map(async (b) => [b.key, await this.value(b, !only || b.key === only ? seed : 1)])));
  }

  // ---- 3. the same record twice, and what saves it ----
  private plan({ end, answers, leave }: Ending): Plan {
    return { menu: this.menu, boxes: this.boxes.map(({ key, at }) => ({ key, at })), kept: [...this.kept, ...runs(this.outside())], endKeys: end, answers: [...this.between, ...answers], leaveKeys: leave, opened: this.opened };
  }
  private outside() {
    const inside = new Set([...this.boxes.map((b) => b.at), ...this.kept].flatMap(([r, c, n]) => Array.from({ length: n }, (_, i) => r * 80 + c + i)));
    return this.setup.idle.filter((i) => !inside.has(i));
  }
  private async tryEnding(ending: Ending, values: Vals, work: Work): Promise<Kept & { ending: Ending; /** how many answers it knew at the start */ asked: number }> {
    const { got, stop, files } = await this.run({ op: 'record', plan: this.plan(ending), values, explore: true }, work);
    const name = await this.keep(files);
    // What the program asked on the way belongs to the ending from now on.
    const more = (got?.extra ?? []).map((x) => ({ whenShown: x.words, press: x.keys.map(press) }));
    if (stop?.ask) this.asked.push({ about: 'a question of the program', ...stop.ask, settles: ['how to go on after this question'] });
    const typed = Object.fromEntries(Object.entries(values).filter(([, v]) => v));
    const landed = await this.judge.ask('record', { before: 'book', after: name, file: this.file || undefined, typed });
    return { name, stop, shown: got?.shown ?? {}, landed, values, asked: ending.answers.length, ending: { ...ending, answers: [...ending.answers, ...more] } };
  }
  private async twice() {
    this.stage('pair');
    this.base = await this.record(1);
    const ways: Ending[] = this.asksAtEnd ? [this.asksAtEnd] : [];
    ways.push(...LAST_KEYS.map((k) => ({ end: steps([k]), answers: [], leave: ESC })));
    for (const way of ways) {
      const [a, b] = await Promise.all([1, 2].map(() => this.tryEnding(way, this.base, { stage: 'pair' })));
      if (!a!.landed || !b!.landed || a!.landed.file !== b!.landed.file) continue;
      this.good = a!.ending;
      this.pair = [a!, b!];
      this.file = a!.landed.file;
      await this.compare();
      return;
    }
    throw new NotLearned('no ending that we may press left a living record', this.asked);
  }
  private async compare() {
    const [a, b] = this.pair;
    const { row } = a.landed!;
    const [{ columns }, { noise }, bytes] = await Promise.all([
      this.judge.ask('columns', { folder: a.name, file: this.file, row, typed: [] }),
      this.judge.ask('causes', { file: this.file, row, one: a.name, two: b.name, changed: [] }),
      this.judge.ask('bytes', { folder: a.name, file: this.file, row, other: b.name }),
    ]);
    this.columns = columns;
    this.places = bytes.columns;
    this.tell({ t: 'record', file: this.file, row, bytes, columns, size: bytes.record.at + bytes.record.len, noise });
  }

  // ---- 4. one box at a time ----
  private async oneByOne() {
    this.stage('boxes');
    const [a, b] = this.pair;
    const { row } = a.landed!;
    const seen = new Map<string, { alone: string[] | null; held: string[] }>();
    /** What the finished copies prove so far, in the order of the boxes. */
    const prove = async () => {
      const boxes = this.boxes.filter((x) => seen.has(x.key));
      const got = await this.judge.ask('prove', { boxes: boxes.map((x) => ({ key: x.key, ...seen.get(x.key)! })) });
      return new Map(boxes.map((x, i) => [x.key, got[i]!]));
    };
    await Promise.all(this.boxes.map(async (x) => {
      const values = await this.record(2, x.key);
      const word = values[x.key]!;
      const g = word === this.base[x.key] ? null : await this.tryEnding(this.good, values, { stage: 'boxes', box: x.key, value: word });
      if (!g?.landed || g.landed.file !== this.file) {
        seen.set(x.key, { alone: null, held: a.landed!.found[x.key] ?? [] });
        return;
      }
      const { byBox } = await this.judge.ask('causes', { file: this.file, row, one: a.name, two: b.name, changed: [[x.key, g.name, g.landed.row]] });
      seen.set(x.key, { alone: byBox[x.key] ?? [], held: g.landed.found[x.key] ?? [] });
      const column = (await prove()).get(x.key)![0];
      if (!column) return;
      x.column = column;
      await this.tellFound(x, word, g);
    }));
    const all = await prove();
    for (const x of this.boxes) x.column = all.get(x.key)![0] ?? undefined;
    const idle = this.boxes.filter((x) => x.known.whose === 'letter' && !(x.column && x.known.stays));
    if (idle.length && idle.length < this.boxes.length) {
      // The box took one letter only because it had to take something, and the letter went nowhere. Nobody types there.
      this.boxes = this.boxes.filter((x) => !idle.includes(x));
      this.names = this.names.filter((n) => this.boxes.some((x) => equal(x.at, n.at)));
      this.kept.push(...idle.map((x) => x.at));
      await this.twice();
      await this.oneByOne();
      return;
    }
    const typed = this.boxes.flatMap((x) => x.column ?? []);
    const { key } = await this.judge.ask('columns', { folder: a.name, file: this.file, row, typed });
    if (!key) throw new NotLearned('no column names one row alone');
    this.keyColumn = key;
    const own = await this.ownColumns(typed);
    const understood = await this.judge.ask('understood', { folder: a.name, file: this.file, known: [...typed, ...own] });
    this.tell({ t: 'columns', boxes: this.shown(), places: this.places, understood });
    const lost = this.boxes.filter((x) => !x.column).map((x) => x.key);
    if (lost.length) throw new NotLearned(`no column is proven for: ${lost.join(', ')}`, lost.map((k) => ({ about: `the box ${k}`, question: `Where does the program keep ${k}?`, answers: [], settles: [k] })));
  }
  private async tellFound(x: Box, word: string, g: Kept) {
    const column = x.column!;
    const [bytes, mine] = await Promise.all([
      this.judge.ask('bytes', { folder: g.name, file: this.file, row: g.landed!.row, other: this.pair[0].name }),
      this.judge.ask('mine', { before: 'book', after: g.name, file: this.file, row: g.landed!.row }),
    ]);
    this.tell({ t: 'found', found: { key: x.key, column, word, stored: mine[column] ?? '', bytes, type: this.columns.find((c) => c.name === column)?.type ?? '' } });
  }
  /** Columns that no box fills and that we can explain: they hold what a box showed that the program filled in itself. */
  private async ownColumns(typed: string[]) {
    const show = Object.fromEntries((await Promise.all(this.kept.map(async (at) => [at.join(), (await this.judge.ask('content', { frame: this.form, table: this.given.table, at })).trim()] as const))).filter(([, v]) => v));
    if (!Object.keys(show).length) return [];
    const row = await this.judge.ask('held', { before: 'book', after: this.pair[0].name, file: this.file, typed: show });
    return Object.values(row).flatMap((columns) => { const free = columns.filter((c) => !typed.includes(c)); return free.length === 1 ? free : []; });
  }

  /** Takes one key away at a time, as long as the same record still lands. What nobody needs does not belong to the way to save. */
  private async shorten() {
    const full = Object.keys(this.pair[0].landed!.found).length;
    const fine = (g: Awaited<ReturnType<Learner['tryEnding']>>) => !g.stop && !!g.landed && Object.keys(g.landed.found).length >= full && g.ending.answers.length === g.asked;
    const attempt = (e: Ending) => this.tryEnding(e, this.base, { stage: 'more' });
    for (let n = 0; n < 8; n++) {
      const { end, answers, leave } = this.good;
      const less: Ending[] = [
        ...(leave.length ? [{ end, answers, leave: leave.slice(0, -1) }] : []),
        ...(end.length > 1 ? end.map((_, i) => ({ end: end.toSpliced(i, 1), answers, leave })) : []),
        ...answers.map((_, i) => ({ end, answers: answers.toSpliced(i, 1), leave })),
      ];
      const got = (await Promise.all(less.map(attempt))).find(fine);
      // Two copies must agree before a key goes: once can be luck.
      if (!got || !fine(await attempt(got.ending))) return;
      this.good = got.ending;
    }
  }

  // ---- 5. the small print: choices, short lists, empty boxes, letters ----
  private async tries(todo: [Box, string][]) {
    const got = await Promise.all(todo.map(([x, v]) => this.tryEnding(this.good, { ...this.base, [x.key]: v }, { stage: 'more', box: x.key, value: v })));
    for (const g of got) if (g.landed) this.good.answers.push(...g.ending.answers.filter((n) => !this.good.answers.some((o) => o.whenShown === n.whenShown)));
    return todo.map(([box, value], i) => ({ box, value, got: got[i]! }));
  }
  private async more() {
    this.stage('more');
    await this.shorten();
    const type = (x: Box) => this.columns.find((c) => c.name === x.column)!;
    for (const x of this.boxes) {
      const c = type(x);
      if ((x.guess.kind === 'text' || x.guess.kind === 'digits') && !x.guess.mask && !['C', 'D', 'L', 'M'].includes(c.type)) x.guess = { ...x.guess, kind: 'number', places: c.places };
    }
    const letters = this.boxes.filter((x) => x.known.whose === 'letter' && x.at[2] === 1);
    const short = this.boxes.filter((x) => x.known.whose === 'ours' && x.guess.kind === 'text' && x.at[2] <= 3);
    const one = letters.flatMap((x) => [...new Set([x.known.value, ...'SNYXMFQZ'])].map((v): [Box, string] => [x, v]));
    const list = (await Promise.all(short.map(async (x) => [...new Set(await Promise.all(Array.from({ length: 10 }, (_, n) => this.value(x, n + 1))))].map((v): [Box, string] => [x, v])))).flat();
    const [took, empty] = await Promise.all([this.tries([...one, ...list]), this.tries(this.boxes.map((x): [Box, string] => [x, '']))]);
    const good = (t: (typeof took)[number]) => !!t.got.landed && !t.got.stop && (t.got.landed.found[t.box.key] ?? []).includes(t.box.column!);
    for (const x of letters) {
      const yes = took.filter((t) => t.box === x && good(t)).map((t) => t.value);
      if (yes.length && !(yes.includes('Q') && yes.includes('Z'))) x.choices = yes; // Q and Z are the control: a box that takes both takes anything
    }
    for (const x of short) {
      const mine = took.filter((t) => t.box === x);
      const yes = mine.filter(good).map((t) => t.value);
      if (yes.length && yes.length < mine.length) x.pool = yes;
    }
    this.open = took.flatMap(({ box, value, got: { stop } }) => (stop?.ask ? [{ box, value, question: { box: box.key, value, text: stop.ask.question, answers: stop.ask.answers } }] : []));
    // It may stay empty when its own column is empty then, and every other box still stands in its own column.
    await Promise.all(empty.map(async ({ box, got }) => {
      const row: Vals = got.landed ? await this.judge.ask('mine', { before: 'book', after: got.name, file: this.file, row: got.landed.row }) : {};
      const others = this.boxes.every((x) => x === box || !this.base[x.key] || got.landed?.found[x.key]?.includes(x.column!));
      box.required = await this.judge.ask('required', { empty: others && row[box.column!]?.trim() === '', stopped: !!got.stop, kind: type(box).type });
    }));
    await this.letters();
  }
  /** Only a letter that we typed, saw in the box and found in the file may ever be typed for a person. */
  private async letters() {
    const type = (x: Box) => this.columns.find((c) => c.name === x.column)!;
    const places = this.boxes.filter((x) => x.at[2] > 1 && x.known.whose === 'ours' && !x.choices && x.guess.kind === 'text' && !x.guess.mask && !x.pool && type(x).type === 'C');
    const room = (x: Box) => Math.min(x.at[2], type(x).len);
    places.sort((a, b) => Number(a.known.capitals) - Number(b.known.capitals) || room(b) - room(a));
    const proven = new Set<string>();
    const count = async (g: Kept) => {
      if (!g.landed) return;
      const row = await this.judge.ask('mine', { before: 'book', after: g.name, file: this.file, row: g.landed.row });
      for (const x of places) for (const c of await this.judge.ask('proven', { typed: g.values[x.key] ?? '', stored: row[x.column!] ?? '', shown: g.shown[x.key] ?? '' })) proven.add(c);
    };
    await count(this.pair[0]);
    let rest = await this.judge.ask('letters', { table: this.given.table });
    for (const [turn, size] of [99, 99, 8, 3].entries()) {
      // One box in each copy gets them, and each turn it is another box: one that drops a letter must not hide the others.
      const todo: [Box, string][] = [];
      let left = rest.filter((c) => !proven.has(c));
      while (left.length && places.length && todo.length < 8) {
        const x = places[turn % places.length]!;
        const n = Math.min(size, room(x));
        todo.push([x, left.slice(0, n).join('')]);
        left = left.slice(n);
      }
      if (!todo.length) break;
      for (const { got } of await this.tries(todo)) await count(got);
      rest = rest.filter((c) => !proven.has(c));
    }
    this.proven = [...proven].sort().join('');
  }

  // ---- 6. the map, and a new start ----
  private async build(openRow: FormMap['openRow']) {
    const covered = [...this.boxes.map((x) => x.at), ...this.kept, ...runs(this.outside())];
    const { ask } = this.judge;
    const [title, screenPrint, look] = await Promise.all([
      ask('title', { frame: this.opened, table: this.given.table, first: this.boxes[0]!.at, covered }),
      ask('print', { frame: this.opened, table: this.given.table, holes: covered }),
      ask('look', { frame: this.opened, table: this.given.table }),
    ]);
    if (!title) throw new NotLearned('no title stands over the form');
    const day = (x: Box) => this.columns.find((c) => c.name === x.column)?.type === 'D';
    const built = await ask('build', {
      seen: {
        formId: `${this.id.program}-${this.id.form}`, formName: this.id.name || title.text, programId: this.id.program, language: this.given.language, table: this.given.table, tableProof: this.tableProof,
        keyboard: this.given.keyboard, evidenceId: `learner-${this.id.program}-${this.id.form}`, provenLetters: this.proven, startKeys: [], pathKeys: this.menu, names: this.names,
        boxes: this.boxes.map((x) => ({
          at: x.at, column: x.column!, required: x.required, capitals: x.known.capitals, mask: x.guess.mask ?? null, choices: x.choices ?? null, places: null,
          date: day(x) ? [x.known.how === '1' ? 'mdy' : 'dmy', x.guess.yearDigits || 2] : null,
          hint: day(x) ? `like ${this.base[x.key]}` : x.known.whose === 'borrowed' || x.pool ? 'It must be one that the program knows already' : null,
        })),
        endKeys: this.good.end, leaveKeys: this.good.leave, afterSaveAnswers: [...this.between, ...this.good.answers], title, screenPrint, maskedCells: [...this.kept, ...runs(this.outside())],
        file: this.file, keyColumn: this.keyColumn, openRow, dangerKeys: look.keys.filter((k) => k.role === 'danger' && !['F11', 'F12'].includes(k.key)).map((k) => ({ label: k.word, press: { key: k.key } })),
      },
      before: 'book', afters: this.pair.map((p) => p.name),
    });
    if (built.problems.length) throw new NotLearned(`the map breaks a rule of the contract: ${built.problems.join('; ')}`);
    return built;
  }
  private keyOf(map: FormMap, values: Vals) { const box = map.boxes.find((x) => x.column === map.keyColumn); return box && values[box.key]; }
  private mapPlan(map: FormMap): Plan {
    return { menu: map.pathKeys, boxes: map.boxes.map((rule) => ({ key: rule.key, at: rule.at, rule })), kept: map.maskedCells, endKeys: map.endKeys, answers: map.afterSaveAnswers, leaveKeys: map.leaveKeys, opened: this.opened };
  }
  private reopen(map: FormMap, values: Vals, files: Files, work: Work): Promise<Outcome<'reopen'>> {
    const plan = { ...this.mapPlan(map), menu: map.openRow.keys };
    return this.run({ op: 'reopen', plan, by: map.openRow.by === 'key' ? 'key' : 'last', keyBox: map.boxes.find((x) => x.column === map.keyColumn)?.key, key: this.keyOf(map, values) }, work, files);
  }
  /** How the program shows a record again, after a new start on the files of the first copy. */
  private async again() {
    this.stage('again');
    const { files, run } = await this.run({ op: 'record', plan: this.plan(this.good), values: this.base, explore: true }, { stage: 'again' });
    const after = await this.keep(files);
    const by = (kind: 'key' | 'last', more: string[]) => ({ by: kind, keys: [...this.menu, ...steps(more)] });
    for (const way of [by('key', []), by('last', ['End']), by('last', ['PageDown']), by('last', ['PageUp']), by('last', [])]) {
      let built = await this.build(way);
      const { got, run: seen } = await this.reopen(built.map, this.base, files, { stage: 'again' });
      if (!got) continue;
      const said = await this.judge.ask('proof', { map: built.map, before: 'book', after, asked: this.base, run: run!, again: [seen!, this.opened], bad: null });
      if (said.state === 'notSaved' || !said.openedAgain) continue;
      if (way.by === 'key' && !got.typed) built = await this.build({ ...way, by: 'last' }); // nobody asked for a key on this way
      return built;
    }
    throw new NotLearned('the record is in the file, but the program did not show it after a new start', [{ about: 'the way to a record', question: 'Which keys show a saved record?', answers: [], settles: ['the second look at every record'] }]);
  }

  // ---- 7. the test that decides ----
  private async test(built: { map: FormMap; form: Form }) {
    const { map } = built;
    const digest = (of: unknown) => this.judge.ask('digest', { of });
    const sha = await digest(map);
    const one = async (part: Try['part'], values: Vals, wrong?: { box: string; what: string }): Promise<Try> => {
      const work: Work = { stage: part === 'unseen' ? 'unseen' : 'test' };
      const made = await this.run({ op: 'record', plan: this.mapPlan(map), values, explore: false }, work);
      const name = await this.keep(made.files);
      const again = made.stop ? undefined : await this.reopen(map, values, made.files, work);
      const said = await this.judge.ask('proof', { map, before: 'book', after: name, asked: values, run: made.run!, again: again?.got ? [again.run!, this.opened] : null, bad: wrong?.box ?? null });
      this.judge.forget(name);
      const got: Try = { part, values, map: sha, state: said.state, openedAgain: said.openedAgain, fate: said.bad?.fate ?? null };
      const there = said.state !== 'notSaved' && said.openedAgain;
      const ok = part === 'bad' ? said.state === 'notSaved' && (got.fate === 'refused' || got.fate === 'unfinished') : there;
      this.tell({ t: 'try', part, ok, undated: there && said.state === 'savedDateNotProven', unread: there && !!said.notRead?.length, why: said.bad?.how ?? made.stop?.why ?? again?.stop?.why ?? said.why ?? undefined, what: wrong?.what });
      return got;
    };
    this.stage('test');
    const bad = await this.badRecord();
    const tries = await Promise.all([...(await Promise.all([11, 12, 13, 14, 15].map((s) => this.record(s)))).map((v) => one('test', v)), ...(bad ? [one('bad', bad.values, bad)] : [])]);
    // By where a box begins: its width was not always known.
    const begins = (at: string) => at.split(',', 2).join();
    const places = this.typed.map((t) => Object.fromEntries(Object.entries(t).map(([at, text]) => [begins(at), text])));
    const earlier = places.map((t): Vals => Object.fromEntries(this.boxes.map((b) => [b.key, t[begins(b.at.join())] ?? ''])));
    // Made only now, after the map is fixed and the test records are done.
    this.stage('unseen');
    const from = 1000 + crypto.getRandomValues(new Uint16Array(1))[0]!;
    tries.push(...await Promise.all((await Promise.all([0, 1, 2, 3, 4].map((n) => this.record(from + n)))).map((v) => one('unseen', v))));
    const verdict = await this.judge.ask('publish', { tries, earlier });
    this.tell({ t: 'end', verdict, ...built });
    for (const { question } of this.open) this.tell({ t: 'question', question });
    return { verdict, ...built };
  }
  /** A person has read the question. The value that led to it is tried again, and then every test runs again, because the map is another one. */
  async answer(question: Question, letter: string, copies: Copies<Work>) {
    this.copies = copies;
    this.setup.told = [...this.setup.told.filter((x) => x.question !== question.text), { question: question.text, answer: letter }];
    this.stage('more');
    const todo = this.open.filter((o) => o.question.text === question.text);
    for (const { box, value, got } of await this.tries(todo.map((o): [Box, string] => [o.box, o.value]))) {
      if (!got.landed || got.stop || !(got.landed.found[box.key] ?? []).includes(box.column!)) throw new NotLearned(`with this answer ${value} did not reach the file: ${got.stop?.why ?? 'no new record'}`);
      box.choices = [...(box.choices ?? []), value];
      await this.tellFound(box, value, got);
    }
    this.open = this.open.filter((o) => !todo.includes(o));
    return this.test(await this.again());
  }
  private async badRecord() {
    for (const x of this.boxes) {
      const { mask: _, ...want } = x.guess;
      const got = await this.judge.ask('bad', { want: { ...want, choices: x.choices ?? [] } });
      if (got) return { values: { ...await this.record(16), [x.key]: got[0] }, what: got[1], box: x.key };
    }
    return undefined;
  }
}
