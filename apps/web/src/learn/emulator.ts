// One old computer, for any program: load js-dos, switch it on, read its screen, press its keys, take its files.
// The way to read the screen from memory was worked out in src/local/pc.worker.ts and docs/spikes/practice.md. That file waits for the
// menu of one program, so it cannot start a program that nobody knows yet. This one knows no program at all.
import type { Files } from './rules';

/** A program for the browser that is not compiled yet. Each worker compiles its own: see kit.ts. */
export type Code = Uint8Array<ArrayBuffer>;
export interface Power { engine: string; wasm: Code }
export interface Screen { mode: number; cells: Uint8Array; colours: Uint8Array; cursor: [number, number] }

interface Engine {
  HEAPU8: Uint8Array; HEAPU16: Uint16Array;
  FS: {
    mkdirTree(path: string): void; writeFile(path: string, bytes: Uint8Array | string): void; readFile(path: string): Uint8Array;
    readdir(path: string): string[]; stat(path: string): { size: number; mtime: Date };
  };
  memoryContents: { memBase: number };
  _dumpMemory(withRegisters: boolean): void;
  callMain(args: string[]): void;
  receive(message: unknown): void;
  messageHandler(message: unknown): void;
}
type Load = (own: object) => Promise<Engine>;

const scope = self as unknown as { postMessage: (m: unknown, moved?: Transferable[]) => void };
/** The worker's own way to speak. js-dos gets another one below. */
export const say = scope.postMessage.bind(self);
const BOOK = '/home/web_user/book';

/** js-dos sleeps by sending itself a message through its page. We send it back from here. */
const loop = new MessageChannel();
let engineOnce: Promise<Load> | undefined;
let session = '';
let count = 0;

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

export class Emulator {
  /** How often the old computer had a rest. It rests when it has done the work of a moment, so this counts its own time, also on a slow computer. */
  rests = 0;
  onRest: (now?: boolean) => void = () => {};
  private M!: Engine;
  private base = 0;
  private video = 0;
  private own = '';
  private sleepers = new Set<{ until: number; wake: () => void }>();
  private runs = false;
  private pausedAt = 0;
  private lost = 0;

  async start(power: Power, files: Files, lines: string[], today: string) {
    const load = await (engineOnce ??= loadEngine(power.engine));
    const own = this.own = session = `copy ${++count}`;
    loop.port2.onmessage = (e: MessageEvent<{ sessionId: string }>) => {
      if (e.data.sessionId !== session) return; // a computer that was switched off sleeps for good
      this.rests++;
      this.tick();
      this.M.receive({ data: { name: 'wc-sync-sleep', props: e.data } });
    };
    scope.postMessage = (m) => {
      const { name, props } = (m ?? {}) as { name?: string; props?: unknown };
      if (name === 'ws-sync-sleep') loop.port1.postMessage(props);
    };
    let ready = () => {};
    const waits = new Promise<void>((done) => { ready = done; });
    // A file that is no program never calls back. Without this the copy would wait for ever.
    let fail: (why: unknown) => void = () => {};
    const broke = new Promise<never>((_, no) => { fail = no; });
    broke.catch(() => {}); // it can also come when nobody waits any more
    this.M = await Promise.race([broke, load({
      postMessage: (name: string) => { if (name === 'ws-ready') ready(); },
      onAbort: (why: unknown) => { fail(new Error(`js-dos gave up: ${String(why)}`)); },
      instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
        void WebAssembly.instantiate(power.wasm, imports).then(({ instance, module }) => done(instance, module)).catch(fail);
        return {};
      },
    })]);
    const M = this.M;
    M.callMain([own]);
    await Promise.race([broke, waits]);
    M.FS.mkdirTree('/home/web_user/.jsdos');
    M.FS.writeFile('/home/web_user/.jsdos/dosbox.conf', `[dosbox]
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
${lines.join('\n')}
`);
    M.FS.mkdirTree(BOOK);
    for (const [name, bytes] of files) M.FS.writeFile(`${BOOK}/${name}`, bytes);
    this.tell('wc-run');
    this.runs = true;
    if (this.pausedAt) this.tell('wc-pause');
  }

  /** Switched off: it gets no answer any more. Its memory goes when the worker goes. */
  end() { if (session === this.own) session = ''; this.sleepers.clear(); }

  private tell(name: string) { this.M.messageHandler({ data: { name, props: { sessionId: this.own } } }); }

  /** A clock that stands still while the computer rests, so no wait runs out behind a hidden page. */
  now() { return (this.pausedAt || performance.now()) - this.lost; }
  /** A pause can come while js-dos still loads. Then nobody is there to hear it, and `start` says it as soon as the old computer runs. */
  pause() { if (!this.pausedAt) { this.pausedAt = performance.now(); if (this.runs) this.tell('wc-pause'); } }
  resume() { if (this.pausedAt) { this.lost += performance.now() - this.pausedAt; this.pausedAt = 0; if (this.runs) this.tell('wc-resume'); this.tick(); } }

  /** Safari lets no timer run while js-dos sends itself messages. So each of those messages also looks who has slept enough. */
  private tick = () => {
    if (this.pausedAt) return;
    const now = this.now();
    for (const s of this.sleepers) if (now >= s.until) { this.sleepers.delete(s); s.wake(); }
    this.onRest();
  };
  sleep(ms: number) { return new Promise<void>((wake) => { this.sleepers.add({ until: this.now() + ms, wake }); setTimeout(this.tick, ms + 1); }); }

  private word(at: number) { return this.M.HEAPU8[this.base + at]! | (this.M.HEAPU8[this.base + at + 1]! << 8); }

  /** Where these bytes stand in the engine's memory, outside of its own copy of them. */
  private places(want: Uint8Array, from: number, size: number) {
    const hits: number[] = [];
    const h = this.M.HEAPU8;
    for (let i = h.indexOf(want[0]!); i >= 0; i = h.indexOf(want[0]!, i + 1)) {
      let k = 1;
      while (k < want.length && h[i + k] === want[k]) k++;
      if (k === want.length && (i < from || i >= from + size)) hits.push(i);
    }
    return hits;
  }

  get found() { return this.video > 0; }
  /** Finds the old computer's memory and the picture card's letters. Exactly one place each, or we try again later. */
  find(): boolean {
    if (this.video) return true;
    const { M } = this;
    M.HEAPU16 = new Uint16Array(M.HEAPU8.buffer); // the published build reads this name and never sets it
    M._dumpMemory(false);
    const from = M.memoryContents.memBase;
    const size = 0x100000;
    const copy = M.HEAPU8.slice(from, from + size); // js-dos has given this memory back already, so take it at once
    const cells = copy.subarray(0xb8000, 0xb8fa0);
    if (!cells.some((b, i) => !(i & 1) && b > 32)) return false; // an empty screen could be anywhere
    const bios = this.places(copy.subarray(0x400, 0x500), from, size);
    const screen = this.places(cells, from, size);
    if (bios.length !== 1 || screen.length !== 1) return false;
    this.base = bios[0]! - 0x400;
    this.video = screen[0]!;
    return true;
  }

  screen(): Screen {
    const { HEAPU8: h } = this.M;
    const raw = h.subarray(this.video, this.video + 4000);
    const cells = new Uint8Array(2000);
    const colours = new Uint8Array(2000);
    for (let i = 0; i < 2000; i++) {
      cells[i] = raw[2 * i]!;
      colours[i] = raw[2 * i + 1]!;
    }
    return { mode: h[this.base + 0x449]!, cells, colours, cursor: [h[this.base + 0x451]!, h[this.base + 0x450]!] };
  }

  /** Keys that the program did not take yet. */
  waiting() { return (this.word(0x41c) - this.word(0x41a) + 32) % 32 / 2; }
  /** Our code only runs while the old computer sleeps, so it never sees half a key. */
  press(letter: number, scan = 0) {
    const tail = this.word(0x41c);
    this.M.HEAPU8.set([letter, scan], this.base + 0x400 + tail);
    const next = tail + 2 >= this.word(0x482) ? this.word(0x480) : tail + 2;
    this.M.HEAPU8.set([next & 255, next >> 8], this.base + 0x41c);
  }

  private names() { return this.M.FS.readdir(BOOK).filter((n) => !/^\.\.?$/.test(n)); }
  files(): Files { return this.names().map((n) => [n, this.M.FS.readFile(`${BOOK}/${n}`)]); }
  /** Changes when the program writes to its disk. A hint, never proof. */
  disk(): string { return this.names().map((n) => { const s = this.M.FS.stat(`${BOOK}/${n}`); return `${n}${s.size}${+s.mtime}`; }).join(); }
}
