import type { CloudJob, Field, FormMap, ProgramManifest, ReceiptDraft, ScreenEvidence } from '@1994/contract';
import type { Copy, Directory } from '@1994/lambda/copy';

/** The Rust checker as WebAssembly, `crates/web`. The runner and the page use the same code. */
export interface Rust { check(meta: string, bytes: Uint8Array): string }

/** What the database says about this try: `check_job`. Nothing in it comes from the machine. */
export interface Held {
  request: CloudJob;
  requestHash: string;
  mapVersion: number;
  manifest: ProgramManifest;
  map: FormMap;
  fields: Field[];
  parentRev: number;
  parentSha: string;
  parentObject: string;
  parentObjectVersion: string | null;
  rowVersion: number | null;
  target: { rev: number; sha: string; object: string; objectVersion: string | null } | null;
}

export interface Stored extends Copy { object: string; version: string | null }
export interface Books { parent: Stored; next: Stored; target?: Stored }

export interface Reason { code: string; about: string; why: string }
interface RecordChange { formId?: string; file?: string; key: string; values: Record<string, string>; other: string[] }
interface Answer {
  parentSha: string;
  sha: string;
  mapVersion: number;
  diff: unknown;
  /** The raw rows, by the columns of the file. */
  rowChanges: { added: unknown[]; changed: unknown[]; deleted: unknown[] };
  /** The same rows by the boxes of the form. Only these are published. */
  records: { added: RecordChange[]; changed: RecordChange[]; deleted: RecordChange[] };
  otherRows: Record<string, string>;
  grew: Record<string, number>;
  receipt: ReceiptDraft;
  // What it found and did not refuse. Left out when there was nothing.
  repaired?: unknown; changedNotRead?: unknown; deletedPlaces?: unknown; notInIndex?: unknown;
}
/** What the database keeps of the answer as it is. An undo needs some of it later, and nobody can find it out then. */
const KEPT = ['diff', 'rowChanges', 'records', 'otherRows', 'grew', 'repaired', 'changedNotRead', 'deletedPlaces', 'notInIndex'] as const;
export interface MachineDays { start: string; end: string }

/** The argument of `write_check`. */
export type Verdict =
  | {
      ok: true; parentRev: number; parentSha: string; sha: string; object: string; objectVersion: string | null; mapVersion: number;
      requestHash: string; proof: ReceiptDraft; evidence: ScreenEvidence | null;
    } & Pick<Answer, (typeof KEPT)[number]>
  | { ok: false; sha: string; object: string; reasons: Reason[] };

/** The book in the store is not the one the database knows. That is our fault, so no entry may be blamed for it. */
export class DamagedStore extends Error {}

function join(copies: Copy[]): Uint8Array {
  const all = new Uint8Array(copies.reduce((sum, c) => sum + c.bytes.length, 0));
  let at = 0;
  for (const c of copies) {
    all.set(c.bytes, at);
    at += c.bytes.length;
  }
  return all;
}

export function judge(rust: Rust, held: Held, books: Books, draft: ReceiptDraft, evidence: ScreenEvidence | null, machineDays: MachineDays): Verdict {
  const { parent, next, target } = books;
  const list = (c?: Copy): Directory | undefined => c?.directory;
  const meta = {
    tables: held.manifest.tables,
    storageTable: held.map.text.storage.table,
    parent: list(parent),
    files: list(next),
    target: list(target),
    input: {
      job: held.request, map: held.map, fields: held.fields, parentRev: held.parentRev, parentSha: held.parentSha,
      rowVersion: held.rowVersion, targetRev: held.target?.rev ?? null, machineDays, draft,
    },
  };
  // Rust reads the three books in this order.
  const result = JSON.parse(rust.check(JSON.stringify(meta), join(target ? [parent, next, target] : [parent, next]))) as { Ok: Answer } | { Err: Reason[] };
  if ('Err' in result) {
    if (result.Err.some((r) => r.code === 'parent') && draft.parentRev === held.parentRev) throw new DamagedStore();
    return { ok: false, sha: draft.sha, object: next.object, reasons: result.Err };
  }
  const { Ok: a } = result;
  if (a.mapVersion !== held.mapVersion) throw new DamagedStore();
  return {
    ok: true, parentRev: held.parentRev, parentSha: a.parentSha, sha: a.sha, object: next.object, objectVersion: next.version,
    mapVersion: a.mapVersion, requestHash: held.requestHash, proof: a.receipt, evidence,
    ...(Object.fromEntries(KEPT.filter((k) => a[k] !== undefined).map((k) => [k, a[k]])) as Pick<Answer, (typeof KEPT)[number]>),
  };
}
