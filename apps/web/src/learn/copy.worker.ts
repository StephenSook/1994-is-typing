// One worker holds one old computer at a time. The page asks for a whole job, like "walk through the form" or "save this record".
// Each job gets a new computer with new memory and a new disk, and ends with its files.
import type { KeyStep, Vals } from '@1994/contract';
import { Copy, Stuck, type Learned, type Note, type Plan, type Setup, type Typed, type Walked } from './copy';
import { Emulator, say, type Code, type Power } from './emulator';
import { loadRules, type Files, type Frame, type Rules, type Run } from './rules';

export type Job =
  /** To the form and away again, with nothing typed. */
  | { op: 'visit' }
  | { op: 'walk'; plan: Plan; learned: Learned }
  | { op: 'record'; plan: Plan; values: Vals; explore: boolean }
  | { op: 'reopen'; plan: Plan; by: 'key' | 'last'; keyBox?: string; key?: string };
export interface Visited { steps: KeyStep[]; first: Frame; opened: Frame; idle: number[] }
export interface Results { visit: Visited; walk: Walked; record: Typed; reopen: { typed: boolean } }
/** Why a copy stopped before its end, and a question that a person must read. */
export interface Stop { why: string; ask?: { question: string; answers: string[] } }
/** `files` is there also when the copy stopped: what it did to them is evidence too. */
export type Outcome<K extends Job['op']> = { got?: Results[K]; stop?: Stop; /** every key and its screen, of a job that proves something */ run?: Run; /** the last text of each place */ entered: Record<string, string>; files: Files };

export type Ask =
  | { t: 'plug'; power: Power; rules: Code; book: Files; letters: string }
  | { t: 'job'; id: number; job: Job; setup: Setup; today: string; /** in place of the book: the files of another copy */ files?: Files }
  | { t: 'pause'; on: boolean };
export type Answer =
  | { t: 'ready' }
  /** Said twice a second while the old computer runs, so that a dead one is noticed. */
  | { t: 'alive' }
  | { t: 'screen'; cells: Uint8Array; colours: Uint8Array; cursor: [number, number] }
  | { t: 'note'; note: Note }
  | { t: 'done'; id: number; outcome: Outcome<Job['op']> }
  | { t: 'broke'; id?: number; why: string };

const tell = say as (answer: Answer, moved?: Transferable[]) => void;
let power: Power;
let rules: Rules;
let book: Files;
let pc: Emulator | undefined;
let paused = false;

/** Sends the screen when it changed, at most 30 times a second. */
function camera(e: Emulator) {
  let at = 0;
  let last = '';
  return (now = false) => {
    if (!now && performance.now() - at < 33) return;
    if (!e.found) return; // looking for the memory is work, and the hands do it when they need it
    const { mode, cells, colours, cursor } = e.screen();
    if (mode !== 3 || cursor[0] > 24 || cursor[1] > 79) return;
    at = performance.now();
    const is = `${cells.join()}${colours.join()}${cursor.join()}`;
    if (is === last) return;
    last = is;
    tell({ t: 'screen', cells, colours, cursor });
  };
}

async function run(job: Job, setup: Setup, files: Files, today: string): Promise<Outcome<Job['op']>> {
  const e = pc = new Emulator();
  await e.start(power, files, setup.given.lines, today);
  if (paused) e.pause();
  const film = camera(e);
  const c = new Copy(e, rules, setup, (note) => { film(true); tell({ t: 'note', note }); });
  let heard = 0;
  e.onRest = () => {
    film();
    if (performance.now() - heard > 500) { heard = performance.now(); tell({ t: 'alive' }); }
  };
  // What the files hold and what the screens showed is evidence also when the copy stopped.
  const left = () => ({ ...((job.op === 'record' || job.op === 'reopen') && { run: c.run }), entered: c.entered, files: e.files() });
  try {
    const got = await (async () => {
      switch (job.op) {
        case 'visit': {
          const way = await c.walkIn();
          const idle = await c.watch(1200);
          for (const key of ['Esc', 'Esc']) await c.press(key);
          await c.still(150);
          return { ...way, idle };
        }
        case 'walk': await c.open(job.plan); return c.walk(job.learned);
        case 'record': {
          await c.open(job.plan);
          const typed = await c.fill(job.plan, job.values);
          return { ...typed, extra: await c.save(job.plan, job.explore) };
        }
        case 'reopen': return c.reopen(job.plan, job.by, job.keyBox, job.key);
      }
    })();
    film(true);
    return { got, ...left() };
  } catch (error) {
    if (!(error instanceof Stuck)) throw error;
    film(true);
    return { stop: { why: error.message, ask: error.ask }, ...left() };
  } finally {
    e.onRest = () => {};
    e.end();
    pc = undefined;
  }
}

self.addEventListener('message', (e: MessageEvent<Ask | undefined>) => {
  const ask = e.data;
  if (ask?.t === 'pause') {
    paused = ask.on;
    if (paused) pc?.pause(); else pc?.resume();
  } else if (ask?.t === 'plug') {
    ({ power, book } = ask);
    const { letters } = ask;
    loadRules(ask.rules).then((r) => { rules = r; r.keep('book', letters, book); tell({ t: 'ready' }); }, (error: unknown) => { tell({ t: 'broke', why: String(error) }); });
  } else if (ask?.t === 'job') {
    const { id } = ask;
    run(ask.job, ask.setup, ask.files ?? book, ask.today).then(
      (outcome) => { tell({ t: 'done', id, outcome }, outcome.files.map(([, b]) => b.buffer as ArrayBuffer)); },
      (error: unknown) => { tell({ t: 'broke', id, why: String(error) }); },
    );
  }
});
