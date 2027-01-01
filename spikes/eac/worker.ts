// One old computer with any DOS program: start it on a copy of some files, look at the screen, press a key, read the disk.
// It talks to js-dos the way apps/web/src/local/pc.worker.ts does, which only knows S.C.C.V.
export type Files = [name: string, bytes: Uint8Array][];
export type Ask =
  | { op: 'start'; engine: string; wasm: WebAssembly.Module; files: Files; conf: string }
  | { op: 'look' } | { op: 'press'; letter: number; scan: number } | { op: 'files' };
interface Engine {
  HEAPU8: Uint8Array; HEAPU16: Uint16Array; memoryContents: { memBase: number };
  FS: { mkdirTree(path: string): void; writeFile(path: string, bytes: Uint8Array | string): void; readFile(path: string): Uint8Array; readdir(path: string): string[]; stat(path: string): { mode: number }; isDir(mode: number): boolean };
  _dumpMemory(withRegisters: boolean): void; callMain(args: string[]): void; receive(message: unknown): void; messageHandler(message: unknown): void;
}
type Load = (own: object) => Promise<Engine>;

const scope = self as unknown as { postMessage: (m: unknown) => void };
const say = scope.postMessage.bind(self);
const BOOK = '/home/web_user/book';
const loop = new MessageChannel(); // js-dos sleeps by sending itself a message through its page. We send it back from here.
let M: Engine;
let base = 0;
let video = 0;
/** 80 letters in a row, in colour. The cash register sets mode 2, which is the same on this card. */
const letters = (mode: number | undefined) => mode === 2 || mode === 3;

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
/** Finds the old computer's memory and the picture card's letters. Exactly one place each, or it is asked again. */
function find() {
  if (video) return true;
  M.HEAPU16 = new Uint16Array(M.HEAPU8.buffer); // the published build reads this name and never sets it
  M._dumpMemory(false);
  const from = M.memoryContents.memBase;
  const copy = M.HEAPU8.slice(from, from + 0x100000);
  const cells = copy.subarray(0xb8000, 0xb8fa0);
  if (!letters(copy[0x449]) || cells.filter((b, i) => !(i & 1) && b > 32).length < 80) return false; // a picture, or nearly nothing
  const bios = places(copy.subarray(0x400, 0x500), from, 0x100000);
  const screen = places(cells, from, 0x100000);
  if (bios.length !== 1 || screen.length !== 1) return false;
  base = bios[0]! - 0x400;
  video = screen[0]!;
  return true;
}
const word = (at: number) => M.HEAPU8[base + at]! | (M.HEAPU8[base + at + 1]! << 8);

/** All files, also the ones in folders. A folder itself ends with a slash and has no bytes. */
const inside = (folder: string): Files => M.FS.readdir(`${BOOK}/${folder}`).filter((n) => !/^\.\.?$/.test(n)).flatMap((n): Files => {
  const name = `${folder}${n}`;
  return M.FS.isDir(M.FS.stat(`${BOOK}/${name}`).mode) ? [[`${name}/`, new Uint8Array()], ...inside(`${name}/`)] : [[name, M.FS.readFile(`${BOOK}/${name}`)]];
});
const jobs = {
  async start({ engine, wasm, files, conf }: Extract<Ask, { op: 'start' }>) {
    const g = globalThis as unknown as Record<string, unknown>;
    g.registerNames = g.registers = undefined; // two names the file sets without declaring them
    let load: Load | undefined;
    g.define = Object.assign((_: unknown, make: () => Load) => { load = make(); }, { amd: true });
    await import(/* @vite-ignore */ engine);
    delete g.define;
    loop.port2.onmessage = (e: MessageEvent<unknown>) => { M.receive({ data: { name: 'wc-sync-sleep', props: e.data } }); };
    scope.postMessage = (m) => {
      const { name, props } = (m ?? {}) as { name?: string; props?: unknown };
      if (name === 'ws-sync-sleep') loop.port1.postMessage(props);
    };
    let ready = () => {};
    const waits = new Promise<void>((done) => { ready = done; });
    M = await load!({
      postMessage: (name: string) => { if (name === 'ws-ready') ready(); },
      instantiateWasm: (imports: WebAssembly.Imports, done: (i: WebAssembly.Instance, m: WebAssembly.Module) => void) => {
        void WebAssembly.instantiate(wasm, imports).then((instance) => { done(instance, wasm); });
        return {};
      },
    });
    M.callMain(['eac']);
    await waits;
    M.FS.mkdirTree('/home/web_user/.jsdos');
    M.FS.writeFile('/home/web_user/.jsdos/dosbox.conf', conf);
    M.FS.mkdirTree(BOOK);
    for (const [name, bytes] of files) if (name.endsWith('/')) M.FS.mkdirTree(`${BOOK}/${name.slice(0, -1)}`); else M.FS.writeFile(`${BOOK}/${name}`, bytes);
    M.messageHandler({ data: { name: 'wc-run', props: { sessionId: 'eac' } } });
  },
  /** The letters as bytes, their colours, where the cursor stands, and how many keys still wait. Nothing while there is only a picture. */
  look: () => (find() && letters(M.HEAPU8[base + 0x449])
    ? { cells: Array.from({ length: 2000 }, (_, i) => M.HEAPU8[video + 2 * i]!), colours: Array.from({ length: 2000 }, (_, i) => M.HEAPU8[video + 2 * i + 1]!), cursor: [M.HEAPU8[base + 0x451]!, M.HEAPU8[base + 0x450]!], waiting: ((word(0x41c) - word(0x41a) + 32) % 32) / 2 }
    : undefined),
  /** Puts a key where the BIOS keeps waiting keys. A keyboard program for Brazil does the same. */
  press({ letter, scan }: Extract<Ask, { op: 'press' }>) {
    const tail = word(0x41c);
    M.HEAPU8.set([letter, scan], base + 0x400 + tail);
    const next = tail + 2 >= word(0x482) ? word(0x480) : tail + 2;
    M.HEAPU8.set([next & 255, next >> 8], base + 0x41c);
  },
  files: (): Files => inside(''),
};
self.addEventListener('message', (e: MessageEvent<Ask | undefined>) => {
  const ask = e.data;
  if (!ask || !Object.hasOwn(jobs, ask.op)) return;
  void Promise.resolve().then(() => (jobs[ask.op] as (a: Ask) => unknown)(ask)).then((ok) => { say({ ok }); }, (bad: unknown) => { say({ bad: String(bad) }); });
});
