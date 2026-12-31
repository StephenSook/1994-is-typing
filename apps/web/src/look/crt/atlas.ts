// The letters as dots. The picture file is a 1-bit PNG, read here without a canvas,
// because some browsers change the pixels a page reads back from one.
import { LETTERS } from './letters.ts';
import type { FontSize } from './fit.ts';

export interface Atlas {
  w: number;
  h: number;
  /** 1 or 0 for each dot of a letter, row by row */
  dots(picture: number): Uint8Array;
  /** how many dots of a letter are on */
  ink(picture: number): number;
}

export async function readAtlas(png: Uint8Array, w: number, h: number): Promise<Atlas> {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const width = view.getUint32(16);
  if (view.getUint32(0) !== 0x89504e47 || width !== w * LETTERS.across || view.getUint8(24) !== 1) throw new Error('not a letter picture of this size');
  const packed: Uint8Array[] = [];
  for (let at = 8; at < png.length; at += 12 + view.getUint32(at)) {
    if (view.getUint32(at + 4) === 0x49444154) packed.push(png.subarray(at + 8, at + 8 + view.getUint32(at)));
  }
  const rows = await unpack(packed);
  const line = width / 8 + 1; // one byte before each row names its filter, always 0 here
  const made = new Map<number, Uint8Array>();
  const dots = (picture: number) => {
    let out = made.get(picture);
    if (out) return out;
    out = new Uint8Array(w * h);
    const top = Math.floor(picture / LETTERS.across) * h;
    const left = (picture % LETTERS.across) * w;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = (rows[(top + y) * line + 1 + ((left + x) >> 3)]! >> (7 - ((left + x) & 7))) & 1;
    made.set(picture, out);
    return out;
  };
  return { w, h, dots, ink: (picture) => dots(picture).reduce((a, b) => a + b, 0) };
}

async function unpack(parts: Uint8Array[]): Promise<Uint8Array> {
  const zip = new DecompressionStream('deflate');
  const into = zip.writable.getWriter();
  // the reader below reports a broken file, so these two need no answer of their own
  for (const p of parts) into.write(p as Uint8Array<ArrayBuffer>).catch(() => undefined);
  into.close().catch(() => undefined);
  const out: Uint8Array[] = [];
  const from = zip.readable.getReader();
  for (let r = await from.read(); !r.done; r = await from.read()) out.push(r.value);
  const all = new Uint8Array(out.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of out) { all.set(p, at); at += p.length; }
  return all;
}

const loading = new Map<FontSize, Promise<Atlas>>();
/** One small file per size, and only the size this display needs. A failed load is tried again next time. */
export function loadAtlas(size: FontSize): Promise<Atlas> {
  let p = loading.get(size);
  if (!p) {
    const [w, h] = size.split('x').map(Number) as [number, number];
    p = fetch(`${import.meta.env.BASE_URL}fonts/spleen-${size}.png`).then(async (r) => {
      if (!r.ok) throw new Error(`letters ${size}: ${r.status}`);
      return readAtlas(new Uint8Array(await r.arrayBuffer()), w, h);
    });
    p.catch(() => loading.delete(size));
    loading.set(size, p);
  }
  return p;
}
