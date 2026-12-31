// The shared checker of crates/web, the same code that the cloud runs, and the packs it reads.
import type { FormMap, PracticeJob, ReceiptDraft, Vals } from '@1994/contract';
import init, { check, encode, decode, read_book } from './checker/web.js';
import type { Files } from './pc.worker';
import { map, tables } from './sccv';

export interface BookRow { number: number; key: string; deleted: boolean; values: Vals; bytes: Vals }
export interface Verdict { sha: string; parentSha: string; unchanged: number; receipt: ReceiptDraft }
interface Reason { code: string; about: string; why: string }

/** The checker said no. Nothing may be saved. */
export class Refusal extends Error {
  constructor(readonly code: string, readonly about: string, why: string) { super(`${code}: ${about}: ${why}`); }
}

const TABLE = 'cp860';
const sorted = (files: Files) => [...files].sort(([a], [b]) => (a < b ? -1 : 1));
export const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

function join(parts: Uint8Array[]) {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all;
}

/** SHA-256 over pairs, each part with its length in front. The checker counts books and seen values the same way. */
async function digest(pairs: [string | Uint8Array, string | Uint8Array][]) {
  const parts = pairs.flat().flatMap((part) => {
    const bytes = typeof part === 'string' ? new TextEncoder().encode(part) : part;
    const length = new Uint8Array(8);
    new DataView(length.buffer).setBigUint64(0, BigInt(bytes.length), true);
    return [length, bytes];
  });
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', join(parts))));
}
export const bookSha = (files: Files) => digest(sorted(files));
export const seenHash = (values: Vals) => digest(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));

function unwrap<T>(json: string): T {
  const answer = JSON.parse(json) as { Ok?: T; Err?: Reason[] | Record<string, unknown> };
  if (answer.Ok !== undefined) return answer.Ok;
  const why = Array.isArray(answer.Err) ? answer.Err[0] : undefined;
  throw new Refusal(why?.code ?? 'book', why?.about ?? map.file, why?.why ?? JSON.stringify(answer.Err));
}

export type Checker = Awaited<ReturnType<typeof loadChecker>>;
export async function loadChecker(wasm: WebAssembly.Module) {
  await init({ module_or_path: wasm });
  const list = (files: Files) => files.map(([name, bytes]) => [name, bytes.length]);
  return {
    encode: (text: string) => encode(TABLE, text),
    decode: (bytes: Uint8Array) => decode(TABLE, bytes),
    /** Every customer in the book that is not deleted. A broken book is refused. */
    rows(files: Files): BookRow[] {
      const read = unwrap<{ file: string; rows: BookRow[] }[]>(read_book(JSON.stringify({ tables, storageTable: TABLE, files: list(files) }), join(files.map(([, b]) => b))));
      return read.find((t) => t.file === map.file)!.rows.filter((r) => !r.deleted);
    },
    check(input: { job: PracticeJob; map: FormMap; parentRev: number; parentSha: string; draft: ReceiptDraft }, parent: Files, next: Files): Verdict {
      const meta = { tables, storageTable: TABLE, parent: list(parent), files: list(next), input };
      return unwrap(check(JSON.stringify(meta), join([...parent, ...next].map(([, b]) => b))));
    },
  };
}
