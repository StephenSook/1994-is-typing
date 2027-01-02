// The old computers, one after another. It loads js-dos once, as its own unchanged file. Every start makes a new computer with
// new memory and a new disk, gives it the book, and lets the driver type. So nothing is fetched again after the first start.
// How the screen is read: js-dos can copy the first megabyte as the old computer sees it. We look once for the place
// where that memory really is, and read and write there from then on. No picture is ever read.
import { onMenu, openCustomer, Stop, typeCustomer, type Frame, type Pc, type Plan, type Step } from './driver';

export type Files = [name: string, bytes: Uint8Array][];
export interface Start { engine: string; /** Not compiled yet. Each worker compiles its own, once. */ wasm: Uint8Array<ArrayBuffer>; files: Files; today: string; seconds: number }
export type Ask = { op: 'start'; start: Start } | { op: 'type'; plan: Plan } | { op: 'open'; plan: Plan } | { op: 'press'; letter: number; scan: number } | { op: 'files' | 'last' | 'nights' | 'cut' | 'rest' | 'off' } | { op: 'hold' | 'go' };
export type Answer =
  | { t: 'frame'; cells: Uint8Array; colours: Uint8Array; cursor: [number, number] }
  | { t: 'pressed'; at: Frame } // the screen right before a person's own key went in
  | { t: 'tell'; step: Exclude<Step, { step: 'starting' }> }
  | { t: 'disk'; files?: Files } // the disk, in the moment when the plug was pulled
  | { t: 'done'; result: unknown }
  | { t: 'stop'; how: Stop['how'] | 'broken'; reason: string };

interface Engine {
  HEAPU8: Uint8Array; HEAPU16: Uint16Array;
  FS: { mkdirTree(path: string): void; writeFile(path: string, bytes: Uint8Array | string): void; readFile(path: string): Uint8Array; readdir(path: string): string[] };
  memoryContents: { memBase: number };
  _dumpMemory(withRegisters: boolean): void;
  callMain(args: string[]): void;
  receive(message: unknown): void;
  messageHandler(message: unknown): void;
}
type Load = (own: object) => Promise<Engine>;

const scope = self as unknown as { postMessage: (m: unknown, moved?: Transferable[]) => void };
const say = scope.postMessage.bind(self) as (answer: Answer) => void;
const BOOK = '/home/web_user/book';
const conf = (today: string) => `[dosbox]
machine=svga_s3
memsize=16
[cpu]
cycles=fixed 20000
[mixer]
nosound=true
[sblaster]
sbtype=none
[autoexec]
@echo off
mount c book
c:
date ${today}
config -securemode
set CLIPPER=F40
SCCV.EXE
`;

/** js-dos sleeps by sending itself a message through its page. We send it back from here. */
const loop = new MessageChannel();
let engineOnce: Promise<Load> | undefined;
let compiled: Promise<WebAssembly.Module> | undefined;
let M: Engine;
let session = '';
let count = 0;
let tell: (name: string) => void;
let base = 0;
let video = 0;

/** While it is held the time of the old computer stands still: no key goes in and nothing runs out. */
let held: number | undefined;
let lost = 0;
const time = () => (held ?? performance.now()) - lost;

/** Safari lets no timer run while js-dos sends itself messages. So each of those messages also looks who has slept enough. */
const sleepers = new Set<{ until: number; wake: () => void }>();
function tick() {
  const now = time();
  for (const s of sleepers) if (now >= s.until) { sleepers.delete(s); s.wake(); }
  watchClock();
  if (filming && now - shownAt >= 33) { shownAt = now; show(); }
}
const sleep = (ms: number) => new Promise<void>((wake) => { sleepers.add({ until: time() + ms, wake }); setTimeout(tick, ms + 1); });
const word = (at: number) => M.HEAPU8[base + at]! | (M.HEAPU8[base + at + 1]! << 8);

/** How often midnight came for the old computer. Its clock counts up from midnight, 18.2 times a second, and goes back to 0. */
let nights = 0;
let clock = 0;
function watchClock() {
  if (!video) return;
  const now = word(0x46c) + word(0x46e) * 65536;
  if (now < clock) nights++;
  clock = now;
}

/** The engine's file knows three ways to be loaded. This is the second one, and it leaves the file as it is. */
async function loadEngine(url: string): Promise<Load> {
  const g = globalThis as unknown as Record<string, unknown>;
  // Two names the file sets without declaring them. As a module it may not do that, so they exist before it runs.
  g.registerNames = g.registers = undefined;
  let load: Load | undefined;
  g.define = Object.assign((_: unknown, make: () => Load) => { load = make(); }, { amd: true });
  await import(/* @vite-ignore */ url);
  delete g.define;
  if (!load) throw new Error('js-dos did not load');
  return load;
}

/** So long js-dos has for its own start, and after that the program for its menu. */
const SLOW = 30000;
async function start({ engine, wasm, files, today, seconds }: Start) {
  const [load, code] = await Promise.all([
    engineOnce ??= loadEngine(engine).catch((error: unknown) => { engineOnce = undefined; throw error; }),
    compiled ??= WebAssembly.compile(wasm).catch((error: unknown) => { compiled = undefined; throw error; }),
  ]);
  const own = session = `practice ${++count}`;
  base = video = nights = 0;
  stands = false;
  clock = Math.max(0, seconds - 10) * 18.2; // so a midnight while it starts counts too
  // A computer that was switched off gets no answer any more, so it sleeps for good and its memory is given back.
  loop.port2.onmessage = (e: MessageEvent<{ sessionId: string }>) => {
    if (e.data.sessionId !== session) return;
    tick();
    M.receive({ data: { name: 'wc-sync-sleep', props: e.data } });
  };
  scope.postMessage = (m, moved) => {
    const { name, props } = (m ?? {}) as { name?: string; props?: unknown };
    if (name === 'ws-sync-sleep') loop.port1.postMessage(props);
    else (say as typeof scope.postMessage)(m, moved);
  };
  let ready = () => {};
  const waits = new Promise<void>((done) => { ready = done; });
  // js-dos asks us for its program and then waits for ever. So when that fails we have to say it ourselves.
  let broke: (error: unknown) => void = () => {};
  const fails = new Promise<never>((_, fail) => { broke = fail; });
  fails.catch(() => undefined); // it can break when nobody waits for it any more
  M = await Promise.race([fails, load({
    onAbort: (why: unknown) => { broke(new Error(`js-dos stopped: ${String(why)}`)); },
    postMessage: (name: string) => { if (name === 'ws-ready') ready(); },
    instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
      WebAssembly.instantiate(code, imports).then((instance) => done(instance, code)).catch(broke);
      return {};
    },
  })]);
  tell = (name) => M.messageHandler({ data: { name, props: { sessionId: own } } });
  M.callMain([own]);
  const late = sleep(SLOW).then(() => { throw new Stop('stopped', 'js-dos does not answer'); });
  late.catch(() => undefined);
  await Promise.race([fails, late, waits]);
  M.FS.mkdirTree('/home/web_user/.jsdos');
  M.FS.writeFile('/home/web_user/.jsdos/dosbox.conf', conf(today));
  M.FS.mkdirTree(BOOK);
  for (const [name, bytes] of files) M.FS.writeFile(`${BOOK}/${name}`, bytes);
  given = files;
  tell('wc-run');
  const end = time() + SLOW;
  while (!find() || !onMenu(frame())) {
    if (time() > end) throw new Stop('stopped', 'the program did not start');
    await Promise.race([fails, sleep(20)]);
  }
}

function places(want: Uint8Array, from: number, size: number) {
  const hits: number[] = [];
  const h = M.HEAPU8;
  for (let i = h.indexOf(want[0]!); i >= 0; i = h.indexOf(want[0]!, i + 1)) {
    let k = 1;
    while (k < want.length && h[i + k] === want[k]) k++;
    if (k === want.length && (i < from || i >= from + size)) hits.push(i);
  }
  return hits;
}

/** Finds the old computer's memory and the picture card's letters. Exactly one place each, or we try again. */
function find(): boolean {
  if (video) return true;
  M.HEAPU16 = new Uint16Array(M.HEAPU8.buffer); // the published build reads this name and never sets it
  M._dumpMemory(false);
  const from = M.memoryContents.memBase;
  const size = 0x100000;
  const copy = M.HEAPU8.slice(from, from + size); // js-dos has given this memory back already, so take it at once
  const cells = copy.subarray(0xb8000, 0xb8fa0);
  if (!cells.some((b, i) => !(i & 1) && b > 32)) return false; // an empty screen could be anywhere
  const bios = places(copy.subarray(0x400, 0x500), from, size);
  const screen = places(cells, from, size);
  if (bios.length !== 1 || screen.length !== 1) return false;
  base = bios[0]! - 0x400;
  video = screen[0]!;
  return true;
}

function frame(): Frame {
  const raw = M.HEAPU8.subarray(video, video + 4000);
  const cells = new Uint8Array(2000);
  const colours = new Uint8Array(2000);
  for (let i = 0; i < 2000; i++) {
    cells[i] = raw[2 * i]!;
    colours[i] = raw[2 * i + 1]!;
  }
  return { mode: M.HEAPU8[base + 0x449]!, cells, colours, cursor: [M.HEAPU8[base + 0x451]!, M.HEAPU8[base + 0x450]!] };
}

const pc: Pc = {
  frame, sleep,
  now: time,
  waiting: () => (word(0x41c) - word(0x41a) + 32) % 32 / 2,
  // Our code only runs while the old computer sleeps, so it never sees half a key.
  press(letter, scan = 0) {
    const tail = word(0x41c);
    M.HEAPU8.set([letter, scan], base + 0x400 + tail);
    const next = tail + 2 >= word(0x482) ? word(0x480) : tail + 2;
    M.HEAPU8.set([next & 255, next >> 8], base + 0x41c);
  },
};

let shown = '';
/** Sends the screen when it changed, at most 30 times a second. */
function show() {
  if (!video) return;
  const { cells, colours, cursor } = frame();
  if (cursor[0] > 24 || cursor[1] > 79) return;
  const now = `${cells.join()}${colours.join()}${cursor.join()}`;
  if (now === shown) return;
  shown = now;
  say({ t: 'frame', cells, colours, cursor: [cursor[0], cursor[1]] });
}
let resting = false;
let stands = false;
let filming = false;
let shownAt = 0;

const disk = (): Files => M.FS.readdir(BOOK).filter((n) => !/^\.\.?$/.test(n)).map((n) => [n, M.FS.readFile(`${BOOK}/${n}`)]);
/** A person's own keys, one after another. Each one waits until the program took the one before it and its screen stands still, so the page knows at which place it went in. */
let keys = Promise.resolve();
async function byHand({ letter, scan }: { letter: number; scan: number }) {
  const own = session;
  const end = performance.now() + 2000;
  for (let was = ''; performance.now() < end; await sleep(8)) {
    if (session !== own) return;
    const { cells, cursor } = frame();
    const now = `${cells.join()}${cursor.join()}`;
    if (!pc.waiting() && now === was) break;
    was = now;
  }
  if (session !== own || !own) return;
  say({ t: 'pressed', at: frame() });
  pc.press(letter, scan);
}
/** What this computer was given. Before the first key of an entry its disk must still be that, byte for byte. */
let given: Files = [];
function untouched() {
  const now = new Map(disk());
  if (now.size !== given.length || given.some(([name, old]) => { const b = now.get(name); return b?.length !== old.length || old.some((x, i) => x !== b[i]); })) throw new Stop('touched', 'somebody worked at the old computer');
}
/** Reads the disk and switches off in one step, so nobody can type anything between the two. */
function last(): Files {
  const files = disk();
  session = '';
  return files;
}
const jobs = {
  start: (ask: Extract<Ask, { op: 'start' }>) => start(ask.start),
  type: (ask: Extract<Ask, { op: 'type' }>) => typeCustomer(pc, ask.plan, (step) => { if ('step' in step && step.step === 'starting') untouched(); else say({ t: 'tell', step }); }),
  open: (ask: Extract<Ask, { op: 'open' }>) => openCustomer(pc, ask.plan),
  press: (ask: Extract<Ask, { op: 'press' }>) => (keys = keys.then(() => byHand(ask))),
  files: async () => disk(),
  last: async () => last(),
  cut: async () => { let files: Files | undefined; try { files = last(); } catch { session = ''; } say({ t: 'disk', files }); },
  nights: async () => { watchClock(); return nights; },
  off: async () => { session = ''; filming = resting = false; },
  rest: async () => { resting = true; stand(); },
};

/** Nobody waits for the end of these. */
const ALONE = new Set<Ask['op']>(['cut', 'off', 'press']);

/** The computer itself stands still while it rests, and while somebody holds it. Before its program runs only its time can stand. */
function stand() {
  const now = resting || held !== undefined;
  if (!video || !session || now === stands) return;
  stands = now;
  tell(now ? 'wc-pause' : 'wc-resume');
}
function hold(on: boolean) {
  if (on === (held !== undefined)) return;
  if (held === undefined) held = performance.now();
  else {
    lost += performance.now() - held;
    held = undefined;
    for (const s of sleepers) setTimeout(tick, s.until - time() + 1);
  }
  stand();
}

/** After these the computer is off. */
const OFF = new Set<Ask['op']>(['last', 'cut', 'off']);
self.addEventListener('message', (e: MessageEvent<Ask | undefined>) => {
  const ask = e.data;
  if (ask?.op === 'hold' || ask?.op === 'go') return hold(ask.op === 'hold');
  if (!ask || !Object.hasOwn(jobs, ask.op)) return;
  filming = true;
  resting = false;
  if (!OFF.has(ask.op) && ask.op !== 'start') stand();
  (jobs[ask.op] as (a: Ask) => Promise<unknown>)(ask).then(
    (result) => { const off = OFF.has(ask.op); if (!off) show(); if (off || ask.op === 'rest') filming = false; if (!ALONE.has(ask.op)) say({ t: 'done', result }); },
    (error: unknown) => { show(); say(error instanceof Stop ? { t: 'stop', how: error.how, reason: error.reason } : { t: 'stop', how: 'broken', reason: String(error) }); },
  );
});
