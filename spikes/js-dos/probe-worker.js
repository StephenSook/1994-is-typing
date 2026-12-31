// The smallest question first: what can a page see of a DOS program that runs in js-dos 8.5.4?
// js-dos is loaded unchanged. This worker only answers the messages its own page would answer.
const M = {};
const SESSION = 'probe';
const loop = new MessageChannel(); // js-dos sleeps by sending itself a message through the page. We answer here.
loop.port2.onmessage = (e) => M.receive({ data: { name: 'wc-sync-sleep', props: e.data } });
const toPage = self.postMessage.bind(self);
self.postMessage = (m, ...rest) => (m?.name === 'ws-sync-sleep' ? loop.port1.postMessage(m.props) : toPage(m, ...rest));

let ready, frame = 0;
const log = [];
M.postMessage = (name, props) => {
  if (name === 'ws-ready') ready();
  if (name === 'ws-update-lines') frame++;
  if (name === 'ws-err' || name === 'ws-warn' || name === 'ws-log' || name === 'ws-exit' || name === 'ws-stdout') log.push(`${name} ${props.message ?? ''}`);
};
const tell = (name, props = {}) => M.messageHandler({ data: { name, props: { sessionId: SESSION, ...props } } });

const BOOK = '/home/web_user/book';
let base = 0; // where the PC's own memory starts inside the WebAssembly memory
let video = 0; // where the picture card keeps its letters. In DOSBox 0.74 that is another place.
const word = (at) => M.HEAPU8[base + at] | (M.HEAPU8[base + at + 1] << 8);

/** The documented way: js-dos copies the first megabyte as the PC sees it. The copy is freed again, so take it at once. */
function dump() {
  M.HEAPU16 = new Uint16Array(M.HEAPU8.buffer); // the published build reads Module.HEAPU16 here and never sets it
  M._dumpMemory(false);
  const at = M.memoryContents.memBase;
  return M.HEAPU8.slice(at, at + 0x100000);
}
/** Every place where `want` stands in the whole WebAssembly memory. */
function places(want, step = 1) {
  const h = M.HEAPU8, hits = [];
  for (let i = h.indexOf(want[0]); i >= 0; i = h.indexOf(want[0], i + 1)) {
    let k = 0;
    while (k < want.length && h[i + k * step] === want[k]) k++;
    if (k === want.length) hits.push(i);
  }
  return hits;
}

const tools = {
  async start({ url, conf, files }) {
    importScripts(url);
    self.onmessage = onmessage_;
    const wait = new Promise((r) => (ready = r));
    M.locateFile = (name) => new URL(name, new URL(url, location.href)).href;
    const t = performance.now();
    await WDOSBOX(M);
    M.callMain([SESSION]);
    await wait;
    M.FS.mkdirTree('/home/web_user/.jsdos');
    M.FS.writeFile('/home/web_user/.jsdos/dosbox.conf', conf);
    M.FS.mkdirTree(BOOK);
    for (const [name, bytes] of files) M.FS.writeFile(`${BOOK}/${name}`, bytes);
    tell('wc-run');
    return performance.now() - t;
  },
  /** Looks for the real places once, with the documented copy as the truth. Exactly one place may match. */
  locate() {
    const t = performance.now(), copy = dump(), dumpMs = performance.now() - t;
    const from = M.memoryContents.memBase, own = (i) => i >= from && i < from + copy.length; // the copy itself does not count
    const bios = places(copy.subarray(0x400, 0x500)).map((i) => i - 0x400).filter((i) => !own(i));
    const cells = places(copy.subarray(0xb8000, 0xb8fa0)).filter((i) => !own(i));
    if (bios.length === 1 && cells.length === 1) [base, video] = [bios[0], cells[0]];
    return { dumpMs, ms: performance.now() - t, bios, cells };
  },
  bios: () => ({ mode: M.HEAPU8[base + 0x449], cols: word(0x44a), page: M.HEAPU8[base + 0x462], start: word(0x44e), rows: M.HEAPU8[base + 0x484] + 1, cursor: [M.HEAPU8[base + 0x451], M.HEAPU8[base + 0x450]], head: word(0x41a), tail: word(0x41c), ring: [word(0x480), word(0x482)], frame }),
  cells: () => M.HEAPU8.slice(video, video + 4000),
  /** Do the direct view and the documented copy agree, over the screen and the first 640 KB? The first 8 bytes of a freed copy are gone. */
  agree() {
    const direct = M.HEAPU8.slice(video, video + 4000), low = M.HEAPU8.slice(base, base + 0xa0000), copy = dump();
    let wrong = 0;
    for (let i = 8; i < low.length; i++) if (low[i] !== copy[i]) wrong++;
    for (let i = 0; i < 4000; i++) if (direct[i] !== copy[0xb8000 + i]) wrong++;
    return wrong;
  },
  push({ scan, letter }) {
    const tail = word(0x41c);
    M.HEAPU8.set([letter, scan], base + 0x400 + tail);
    const next = tail + 2 >= word(0x482) ? word(0x480) : tail + 2;
    M.HEAPU8.set([next & 255, next >> 8], base + 0x41c);
  },
  find: ({ text }) => places([...text].map((c) => c.charCodeAt(0)), 2),
  files: () => M.FS.readdir(BOOK).filter((n) => n[0] !== '.').map((n) => [n, M.FS.readFile(`${BOOK}/${n}`)]),
  log: () => log,
  exit: () => tell('wc-exit'),
};
async function onmessage_(e) {
  const { n, op, arg } = e.data;
  try { toPage({ n, ok: await tools[op](arg ?? {}) }); } catch (err) { toPage({ n, bad: String(err?.stack ?? err) }); }
}
self.onmessage = onmessage_;
