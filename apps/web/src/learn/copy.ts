// The hands of the learner: one copy of an unknown program. It looks, presses, types and reads back.
// The same steps as learn/one.py, learn/walk.py and learn/follow.py. What a screen means, which key may be pressed and what to try
// next is asked from the Rust rules. No name, word or place of any program stands here.
import type { BoxRule, KeyStep, Vals } from '@1994/contract';
import type { Emulator, Screen } from './emulator';
import type { Around, At, Frame, Guess, KeyName, Look, No, Press, Pressed, Rules, Run, Whose } from './rules';

/** What a person has to give before anything can start. */
export interface Given { lines: string[]; table: string; keyboard: string; language: string; menu: string[] }
export interface Setup { given: Given; idle: number[]; seed: number; home: string;
  /** what a person said to questions that the rules could not judge */ told: { question: string; answer: string }[] }
/** What the copies learned about one box so far. */
export interface Known { at: At; label: string | null; guess: Guess; content: string; whose: Whose; value: string; how: string; shown: string; stays: boolean; capitals: boolean }
export interface Step { kind: 'box' | 'question' | 'answers' | 'window'; at?: At; keys: string[]; words: string | null; asks?: string }
export interface Learned { known: Known[]; broke: string[] }
export interface Walked extends Learned { trail: Step[]; end: string; form: Frame }
export interface Plan { menu: KeyStep[]; boxes: { key: string; at: At; rule?: BoxRule }[]; kept: At[]; endKeys: KeyStep[]; answers: { whenShown: string; press: KeyStep['press'][] }[]; leaveKeys: KeyStep[]; opened?: Frame }
export interface Typed { shown: Record<string, string>; extra: { kind: 'question' | 'answers'; words: string; keys: string[] }[] }

/** The copy cannot go on. `ask` holds a question that a person must read. */
export class Stuck extends Error {
  constructor(why: string, readonly ask?: { question: string; answers: string[] }) { super(why); }
}
/** Names to codes: scan code and letter, as the keyboard sends them. */
export const KEYS: Record<string, [scan: number, letter: number]> = {
  Enter: [0x1c, 13], Esc: [1, 27], Backspace: [0x0e, 8], Delete: [0x53, 0], Home: [0x47, 0], End: [0x4f, 0], PageUp: [0x49, 0], PageDown: [0x51, 0],
  Up: [0x48, 0], Down: [0x50, 0], Left: [0x4b, 0], Right: [0x4d, 0], Insert: [0x52, 0], CtrlW: [0x11, 23], CtrlEnd: [0x75, 0],
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`F${i + 1}`, [0x3b + i, 0]])),
};
const HEX = Array.from({ length: 256 }, (_, n) => n.toString(16).padStart(2, '0'));
const hex = (bytes: Uint8Array) => { let out = ''; for (const b of bytes) out += HEX[b]; return out; };
export const frameOf = (s: Screen): Frame => ({ rows: 25, cursor: s.cursor, cells: hex(s.cells), colours: hex(s.colours) });
const same = (a: Uint8Array, b: Uint8Array) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };
const stands = (a: Screen, b: Screen) => a.cursor[0] === b.cursor[0] && a.cursor[1] === b.cursor[1] && same(a.cells, b.cells) && same(a.colours, b.colours);
/** A place belongs to a box only inside its columns. The last one is its start and its width, minus one. */
const inside = ([row, col]: [number, number], [r, c, n]: At) => row === r && col >= c && col < c + n;
const equal = (a: At, b: At) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
const pressOf = (step: string): Press => (step.startsWith('=') ? { command: step.slice(1) } : { key: step });

/** What a copy says while it works. The page shows it, and nothing depends on it. */
export type Note = { t: 'box'; at: At | null; value?: string } | { t: 'key'; key: string } | { t: 'disk' } | { t: 'refused'; key: string; why: string };

export class Copy {
  form?: Frame;
  /** Boxes that show what we typed, with the bytes they show. */
  private ours: { at: At; raw: string }[] = [];
  private typed: string[] = [];
  private keys: string[] = [];
  private f!: Screen;
  private disk = '';
  /** Every key with the screen that it went in on. This is the evidence, and nobody here draws a conclusion from it. */
  private steps: Pressed[] = [];
  /** The last text that went into each place. */
  readonly entered: Record<string, string> = {};
  private idle: Set<number>;

  constructor(private pc: Emulator, private rules: Rules, private setup: Setup, private note: (n: Note) => void) { this.idle = new Set(setup.idle); }

  get run(): Run { return { steps: this.steps, last: this.pc.found ? frameOf(this.pc.screen()) : null }; }
  get frame(): Frame { return frameOf(this.f); }
  private get table() { return this.setup.given.table; }

  // ---- look ----
  private quietly(a: Screen, b: Screen) {
    if (a.cursor[0] !== b.cursor[0] || a.cursor[1] !== b.cursor[1]) return false;
    if (same(a.cells, b.cells) && same(a.colours, b.colours)) return true;
    for (let i = 0; i < 2000; i++) if ((a.cells[i] !== b.cells[i] || a.colours[i] !== b.colours[i]) && !this.idle.has(i)) return false;
    return true;
  }

  /** Waits until the screen stands still. Both clocks count: ours, and how much work the old computer did, so a slow computer is not taken for a still one. */
  async still(quiet = 24, limit = 8000): Promise<Screen> {
    const { pc } = this;
    const end = pc.now() + limit;
    let last = this.pc.screen();
    let since = pc.now();
    let rests = pc.rests;
    for (;;) {
      await pc.sleep(4);
      const now = this.pc.screen();
      if (!this.quietly(now, last)) { last = now; since = pc.now(); rests = pc.rests; }
      else if (now.mode === 3 && !pc.waiting() && pc.now() - since >= quiet && pc.rests - rests >= quiet / 2) break;
      if (pc.now() > end) {
        if (now.mode !== 3) throw new Stuck('a picture stays on the screen, and we read only text');
        break;
      }
    }
    this.f = this.pc.screen();
    const disk = pc.disk();
    if (this.disk && disk !== this.disk) this.note({ t: 'disk' });
    this.disk = disk;
    return this.f;
  }

  private raw([r, c, n]: At) { return hex(this.f.cells.subarray(r * 80 + c, r * 80 + c + n)); }
  /** What the gate has to know besides the screen. */
  private around(before = this.form): Around {
    return { before, ours: this.ours.filter((o) => this.raw(o.at) === o.raw).map((o) => o.at), moving: [...this.idle], told: this.setup.told };
  }
  look(last?: Frame): Look { return this.rules.ask('look', { frame: this.frame, table: this.table, around: this.around(), last }); }
  private content(at: At) { return this.rules.ask('content', { frame: this.frame, table: this.table, at }); }
  private newWords(before?: Frame) { return this.rules.ask('new_words', { folder: this.setup.home, table: this.table, frame: this.frame, before, typed: this.typed }); }

  // ---- press ----
  private no(press: Press, into?: At): No | null {
    return this.rules.ask('may', { frame: this.frame, table: this.table, press, around: this.around(), into });
  }
  /** The one way to a key. The rule decides about the whole screen as it stands, clocks too. When any place of it is different after a wait,
   *  the rule decides again. `box`: the key goes in only while the cursor stands in it. Says whether it went in. */
  private async send(press: Press, [scan, letter]: [number, number], name: string, { box, sofar = '', from }: { box?: At; sofar?: string; from?: string } = {}) {
    const end = this.pc.now() + 8000;
    for (;;) {
      const on = this.f = this.pc.screen();
      if (box && !inside(on.cursor, box)) return false;
      const ours = box && sofar && this.rules.ask('same', { kind: 'text', typed: sofar, shown: this.content(box) });
      const no = this.no(press, ours ? box : undefined);
      if (no) {
        this.note({ t: 'refused', key: name, why: no.kind === 'allow' ? no.why.word : no.why });
        throw new Stuck(no.kind === 'allow' ? `${name} stays out: "${no.why.word}" stands on the screen, and nobody can allow a key on this page` : `${name} stays out: a person must read this question: ${no.why}`);
      }
      while (this.pc.waiting()) {
        if (this.pc.now() > end) throw new Stuck('the program does not take keys');
        await this.pc.sleep(2);
      }
      if (stands(this.pc.screen(), on)) {
        this.steps.push({ on: frameOf(on), press, ...(from && { from }) });
        this.pc.press(letter, scan);
        return true;
      }
      if (this.pc.now() > end) throw new Stuck('the screen does not stand still, so no key can go in on a screen that we looked at');
    }
  }
  private byte(letter: string) {
    const got = this.rules.ask('encode', { table: this.table, text: letter });
    if (!got) throw new Stuck(`the old letters have no ${letter}`);
    return got[0]!;
  }

  /** A key by its name, or `=S` for one letter as an answer. */
  async press(step: string, quiet = 24) {
    const press = pressOf(step);
    const code = 'key' in press ? KEYS[press.key] : 'command' in press ? [0, this.byte(press.command)] as [number, number] : undefined;
    if (!code) throw new Stuck(`there is no key ${step}`);
    await this.send(press, code, step);
    this.keys.push(step);
    this.note({ t: 'key', key: step });
    return this.still(quiet);
  }

  /** Letters into one box, only while the cursor stands in it. Says how many went in, and which ones changed nothing. */
  private async type(at: At, text: string, from?: string) {
    this.note({ t: 'box', at, value: text });
    this.typed.push(text);
    this.entered[at.join()] = text;
    const [row] = at;
    const line = (s: Screen) => s.cells.subarray(row * 80, row * 80 + 80);
    const silent: number[] = [];
    let typed = 0;
    for (const letter of text) {
      const was = this.pc.screen();
      if (!await this.send({ typed: letter }, [0, this.byte(letter)], 'a letter', { box: at, sofar: text.slice(0, typed), from })) break;
      const end = this.pc.now() + 60;
      const rests = this.pc.rests + 60;
      for (;;) {
        const now = this.pc.screen();
        if (now.cursor[0] !== was.cursor[0] || now.cursor[1] !== was.cursor[1] || !same(line(now), line(was))) break;
        if (this.pc.now() > end && this.pc.rests > rests) { silent.push(typed); break; }
        await this.pc.sleep(1);
      }
      typed++;
    }
    await this.still();
    this.ours = [...this.ours.filter((o) => !equal(o.at, at)), { at, raw: this.raw(at) }];
    return { typed, silent };
  }

  /** Empty the box. Backspace first, because it never leaves a box. Home and End can jump away in a list. */
  private async clear(at: At) {
    const often = (key: string) => Array<string>(at[2]).fill(key);
    ways: for (const how of [often('Backspace'), ['Home', ...often('Delete')], ['End', ...often('Backspace')]]) {
      for (const key of how) {
        if (this.no({ key })) continue ways;
        await this.send({ key }, KEYS[key]!, key);
        if ((key === 'Home' || key === 'End') && (await this.still(12)).cursor[0] !== at[0]) return;
      }
      await this.still();
      const { here } = this.look();
      if (!here || !equal(here, at) || !/[1-9A-Za-z]/.test(this.content(at))) return;
    }
  }

  // ---- open ----
  /** The first screen of a program that nobody knows: something stands on it, and it does not change for a second. */
  async first() {
    const end = this.pc.now() + 30000;
    while (!this.pc.find()) {
      if (this.pc.now() > end) throw new Stuck('the program did not start');
      await this.pc.sleep(20);
    }
    for (;;) {
      await this.still(900);
      if (this.f.cells.reduce((n, b) => n + Number(b !== 0 && b !== 32), 0) > 60) return this.frame;
      if (this.pc.now() > end) throw new Stuck('the program shows nothing');
    }
  }
  /** The person's keys to the form, slowly, because nobody knows yet what to wait for. Gives back the screen before each key. */
  async walkIn(): Promise<{ steps: KeyStep[]; first: Frame; opened: Frame }> {
    const first = await this.first();
    const steps: KeyStep[] = [];
    let before: Frame | undefined;
    for (const key of this.setup.given.menu) {
      const waitFor = this.newWords(before);
      steps.push({ press: key.startsWith('=') ? { text: key.slice(1) } : { key: key as KeyName }, ...(waitFor && { waitFor }) });
      before = this.frame;
      await this.press(key, 400);
    }
    const offer = this.look().keys.find((k) => k.role === 'add');
    if (offer) {
      steps.push({ press: { key: offer.key } });
      await this.press(offer.key, 400);
    }
    return { steps, first, opened: this.frame };
  }
  /** Cells that move while no key is pressed: a clock. */
  async watch(ms: number) {
    const first = this.pc.screen();
    const end = this.pc.now() + ms;
    while (this.pc.now() < end) {
      await this.pc.sleep(100);
      const now = this.pc.screen();
      for (let i = 0; i < 2000; i++) if (now.cells[i] !== first.cells[i]) this.idle.add(i);
    }
    return [...this.idle];
  }

  /** Waits for words. It gives up when nothing at all moved for a while, in the time of the old computer too. */
  private async shows(words: string) {
    let since = this.pc.now();
    let rests = this.pc.rests;
    let was = this.f;
    while (!this.look().lines.some((l) => l.includes(words))) {
      await this.pc.sleep(20);
      await this.still();
      if (!this.quietly(this.f, was)) { was = this.f; since = this.pc.now(); rests = this.pc.rests; }
      if (this.pc.now() - since > 2000 && this.pc.rests - rests > 1500) throw new Stuck(`waited for "${words}"`);
    }
  }
  /** The same way in, for a copy that knows the words to wait for. */
  async open(plan: Plan) {
    const end = this.pc.now() + 30000;
    while (!this.pc.find()) {
      if (this.pc.now() > end) throw new Stuck('the program did not start');
      await this.pc.sleep(10);
    }
    await this.still(40);
    await this.play(plan, plan.menu, 60);
    if (plan.opened) await this.isForm(plan.opened);
    this.form = this.frame;
  }
  /** The form must be the one that was seen before, letter for letter, but for clocks. */
  private async isForm(want: Frame) {
    const end = this.pc.now() + 8000;
    const differs = () => { const now = this.frame.cells; for (let i = 0; i < 2000; i++) if (!this.idle.has(i) && now.slice(2 * i, 2 * i + 2) !== want.cells.slice(2 * i, 2 * i + 2)) return true; return false; };
    while (differs()) {
      if (this.pc.now() > end) throw new Stuck('this is not the form that we know');
      await this.pc.sleep(20);
      await this.still(40);
    }
  }
  private async play(plan: Plan, steps: KeyStep[], quiet = 24, between?: () => Promise<void>) {
    for (const step of steps) {
      await this.known(plan);
      await between?.();
      if (step.waitFor) await this.shows(step.waitFor);
      await this.press('key' in step.press ? step.press.key : `=${step.press.text}`, quiet);
    }
  }
  /** Answers a question that the map knows. */
  private async known(plan: Plan) {
    const { lines } = this.look();
    const q = plan.answers.find((a) => !plan.endKeys.some((e) => e.waitFor === a.whenShown) && lines.some((l) => l.includes(a.whenShown)));
    if (!q) return false;
    for (const press of q.press) await this.press('key' in press ? press.key : `=${press.text}`, 100);
    return true;
  }

  // ---- the walk: find the boxes of a form that nobody knows ----
  async walk(learned: Learned): Promise<Walked> {
    const first = this.form = this.frame;
    const known = [...learned.known];
    const broke = new Set(learned.broke);
    const seen: At[] = [];
    const trail: Step[] = [];
    let last: { at: At; idea: string } | undefined;
    let maybe: Known | undefined;
    let saved = false;
    const name = (at: At, whose: Whose, value: string, how: string) => `${at.join()}|${whose}|${whose === 'ours' ? value : how}`;
    const done = (end: string): Walked => ({ known, broke: [...broke], trail, end, form: this.form! });
    const find = (at: At) => known.find((k) => equal(k.at, at));
    const forget = (at: At) => { const i = known.findIndex((k) => equal(k.at, at)); if (i >= 0) known.splice(i, 1); };
    const { cells: blank } = first;

    const oneBox = async (at: At, label: string | null, content: string): Promise<[Known, Look]> => {
      const before = this.frame;
      const guess = this.rules.ask('guess', { content, label: label ?? '' });
      for (const { value, whose, how } of this.rules.ask('ideas', { folder: this.setup.home, guess, held: content, seed: this.setup.seed })) {
        const idea = name(at, whose, value, how);
        if (broke.has(idea)) continue;
        last = { at, idea };
        let now = this.look();
        for (let again = 0; again < 2; again++) {
          if (this.content(at) !== content) {
            await this.clear(at);
            const { here } = this.look();
            if (!here || !equal(here, at)) throw new Stuck('clearing a box left it');
          }
          const got = value ? await this.type(at, value) : { silent: [] };
          now = this.look();
          if (!(got.silent.length && got.silent.length < value.length && now.here && equal(now.here, at))) break;
        }
        const shown = this.content(at);
        const inside = !!now.here && equal(now.here, at);
        const asks = !!now.asks?.active && !!now.asks.yes && !inside;
        if (!asks && value && inside && !this.rules.ask('same', { kind: guess.kind, typed: value, shown })) { broke.add(idea); continue; }
        if (inside) {
          if (this.no({ key: 'Enter' })) { broke.add(idea); continue; }
          await this.press('Enter');
        }
        const next = this.look(before);
        if (next.what === 'box' && equal(next.here!, at)) { broke.add(idea); continue; }
        const stays = next.what !== 'box' || this.rules.ask('same', { kind: 'text', typed: value, shown: this.content(at) });
        return [{ at, label, guess, content, whose, value, how, shown, stays, capitals: !!value && shown.trim() !== value && shown.trim() === value.toUpperCase() }, next];
      }
      throw new Stuck('a box takes nothing that we tried');
    };

    try {
      let before = first;
      let now = this.look(first);
      const end = this.pc.now() + 120000;
      while (this.pc.now() < end) {
        const words = this.newWords(before);
        const keys = this.keys.length;
        const { disk } = this;
        const event = (kind: Step['kind'], more: Partial<Step>) => {
          saved ||= trail.length > 0 && this.disk !== disk;
          trail.push({ kind, keys: this.keys.slice(keys), words, ...more });
        };
        if (now.what !== 'question' && now.what !== 'answers' && this.rules.ask('gone', { form: this.form, frame: this.frame, idle: [...this.idle], seen })) return done(saved ? 'saved' : 'the form went away');
        if (now.what === 'box') {
          const at = now.here!;
          const why = saved ? 'saved' : this.rules.ask('ends', { seen, at });
          if (why) return done(why);
          seen.push(at);
          before = this.frame;
          const k = find(at);
          if (k) {
            last = { at, idea: name(at, k.whose, k.value, k.how) };
            if (k.value) await this.type(at, k.value);
            else this.note({ t: 'box', at });
            const { here } = this.look();
            if (here && equal(here, at)) await this.press('Enter');
            now = this.look(before);
            if (now.what === 'box' && equal(now.here!, at)) throw new Stuck('a box refused a value that it took before');
          } else {
            const [one, next] = await oneBox(at, now.label, now.content ?? '');
            now = next;
            if (now.what === 'window') maybe = one;
            else known.push(one);
          }
          // The whole form can come after the first box.
          if (seen.length === 1) { let n = 0; for (let i = 0; i < 4000; i += 2) n += Number(this.frame.cells.slice(i, i + 2) !== blank.slice(i, i + 2)); if (n > 200) this.form = this.frame; }
          trail.push({ kind: 'box', at, keys: [], words });
        } else if (now.what === 'question') {
          if (trail.filter((t) => t.kind === 'question').length > 6) return done('too many questions');
          before = this.frame;
          const asks = this.rules.ask('asked_words', { table: this.table, frame: this.frame, row: now.asks!.row, typed: this.typed });
          if (!asks) throw new Stuck('the program asks something, and only our own value stands in the question');
          await this.answer(now);
          event('question', { asks });
          await this.still(120);
          if (seen.length <= 1) this.form = this.frame; // the rest of the form comes after a first question
          now = this.look(before);
        } else if (now.what === 'window') {
          // A list or a message over the form. Enter takes its line. When that leads on, the box is done.
          before = this.frame;
          await this.press('Enter', 120);
          event('window', {});
          now = this.look(before);
          if (maybe) {
            const { at, whose, value, how } = maybe;
            if (now.what === 'box' && !equal(now.here!, at)) known.push(maybe);
            else {
              broke.add(name(at, whose, value, how));
              if (now.what === 'box') seen.splice(seen.findIndex((s) => equal(s, at)), 1);
            }
            maybe = undefined;
          } else if (trail.slice(-3).filter((t) => t.kind === 'window').length === 3) return done('windows that do not go away');
        } else if (now.what === 'answers') throw new Stuck('the program shows a row of answers, and this page does not choose in one');
        else return done(saved ? 'saved' : 'nothing we know');
        last = undefined;
      }
      return done('time');
    } catch (error) {
      if (!(error instanceof Stuck) || error.ask) throw error;
      if (last) { forget(last.at); broke.add(last.idea); } // the next copy leaves this try out
      return done(error.message);
    }
  }

  /** One letter for a question. The gate decides again when the key is pressed. A question that nobody can judge stops the copy. */
  private async answer(now: Look) {
    const asks = now.asks!;
    if (now.letter === null) throw new Stuck(`a person must read this question: ${asks.text}`, { question: asks.text, answers: [asks.yes, asks.no].filter((a) => a !== null) });
    const before = this.frame.cells;
    await this.press(`=${now.letter}`, 60);
    let n = 0;
    for (let i = 0; i < 2000; i++) if (!this.idle.has(i) && before.slice(2 * i, 2 * i + 2) !== this.frame.cells.slice(2 * i, 2 * i + 2)) n++;
    if (n < 3) await this.press('Enter', 60);
  }

  // ---- a record with a plan ----
  private boxHere(plan: Plan) {
    const { cursor } = this.f;
    return plan.boxes.find((b) => inside(cursor, b.at)) ?? (plan.kept.some((m) => inside(cursor, m)) ? 'pass' : undefined);
  }
  /** Enter still belongs to a full box when the cursor waits just behind it, and no other box stands there. A letter does not. */
  private waits(plan: Plan, { at }: { at: At }) {
    const [row, col] = this.f.cursor;
    return inside([row, col], at) || (row === at[0] && col === at[1] + at[2] && !this.boxHere(plan) && !this.look().here);
  }
  /** Each value into its own box, in the order of the plan. With a rule for a box, the box must show the value. */
  async fill(plan: Plan, values: Vals): Promise<Typed> {
    const shown: Record<string, string> = {};
    const todo = [...plan.boxes];
    for (let n = 0; todo.length; n++) {
      if (n > 3 * plan.boxes.length + 60) throw new Stuck(`the cursor never came to ${todo.length} boxes`);
      await this.still();
      const here = this.boxHere(plan);
      if (!here || here === 'pass' || here.key !== todo[0]!.key) {
        if (await this.known(plan)) continue;
        if (here === 'pass') { await this.press('Enter'); continue; }
        if (here) throw new Stuck(`the cursor is in ${here.key}, next is ${todo[0]!.key}`);
        await this.pc.sleep(20);
        continue;
      }
      const value = values[here.key] ?? '';
      if (value) {
        await this.type(here.at, value, here.key);
      } else this.note({ t: 'box', at: here.at });
      if (this.waits(plan, here)) {
        await this.press('Enter');
        if (value && this.waits(plan, here) && !(await this.known(plan)) && this.waits(plan, here)) throw new Stuck(`the program does not take ${value}`);
      }
      shown[here.key] = this.content(here.at);
      if (here.rule && this.rules.ask('read_box', { frame: this.frame, table: this.table, rule: here.rule }) !== value) throw new Stuck(`the box ${here.key} does not show what was typed`);
      todo.shift();
    }
    this.note({ t: 'box', at: null });
    return { shown, extra: [] };
  }
  /** The keys of the ending. With `explore` it also answers what the plan does not know yet, and hands it back. */
  async save(plan: Plan, explore: boolean) {
    const extra: Typed['extra'] = [];
    await this.play(plan, plan.endKeys, 60);
    for (let n = 0; n < 4; n++) {
      await this.still(60);
      if (await this.known(plan)) continue;
      if (!explore) break;
      const now = this.look(this.frame);
      if (now.what !== 'question') break;
      const words = this.rules.ask('asked_words', { table: this.table, frame: this.frame, row: now.asks!.row, typed: this.typed });
      const keys = this.keys.length;
      await this.answer(now);
      extra.push({ kind: 'question', words: words ?? '', keys: this.keys.slice(keys) });
    }
    await this.play(plan, plan.leaveKeys, 60);
    await this.still(150);
    return extra;
  }
  /** After a new start: the way to a saved record. The key goes into its own box once. */
  async reopen(plan: Plan, by: 'key' | 'last', keyBox: string | undefined, key: string | undefined) {
    let typed = false;
    const typeKey = async () => {
      const here = this.boxHere(plan);
      if (by !== 'key' || typed || !key || !here || here === 'pass' || here.key !== keyBox) return;
      await this.type(here.at, key, keyBox);
      if (this.waits(plan, here)) await this.press('Enter');
      typed = true;
    };
    const end = this.pc.now() + 30000;
    while (!this.pc.find()) {
      if (this.pc.now() > end) throw new Stuck('the program did not start');
      await this.pc.sleep(10);
    }
    await this.still(40);
    await this.play({ ...plan, answers: [] }, plan.menu, 60, typeKey);
    await this.still(60);
    await typeKey();
    await this.still(60);
    return { typed };
  }
}
