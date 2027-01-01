import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { FormMap, ProgramManifest, ReceiptDraft, CloudJob, Form } from '@1994/contract';
import { objectOf, pack, unpack } from '@1994/lambda/copy';
import type { Call } from '@1994/lambda/database';
import type { WebEvent } from '@1994/lambda/web';
import type { Held, Rust } from '../src/judge.ts';
import type { Tools } from '../src/work.ts';

const root = new URL('../../../', import.meta.url);
const bytes = (path: string) => new Uint8Array(readFileSync(new URL(path, root)));
const parsed = (path: string) => JSON.parse(new TextDecoder().decode(bytes(path)));
export type Files = Record<string, Uint8Array>;

/** Counted here once more, so the test does not lean on the Rust hash. */
export function shaOf(files: Files) {
  const h = createHash('sha256');
  for (const name of Object.keys(files).sort()) {
    for (const part of [Buffer.from(name), files[name]!]) {
      const length = Buffer.alloc(8);
      length.writeBigUInt64LE(BigInt(part.length));
      h.update(length).update(part);
    }
  }
  return h.digest('hex');
}

/** The program picks the number of a new customer. So nobody asks for it, and it stands in none of the lists of a receipt. */
const without = (all: Record<string, string>) => { const { code: _, ...rest } = all; return rest; };

/** One customer that was really typed into S.C.C.V. (1994): the clean book, and the book after it. The name is invented. */
export function savedCustomer() {
  const manifest = ProgramManifest.parse(parsed('programs/sccv/manifest.json'));
  const map = FormMap.parse(parsed('programs/sccv/map.json'));
  const form = Form.parse(parsed('programs/sccv/form.json'));
  const save = parsed('crates/check/tests/saves/sccv.json') as {
    run: { values: Record<string, string>; again: Record<string, string>; ms: number };
    rows: number; key: string; parent: string; sha: string; fields: Record<string, string>; changes: Record<string, [number, string][]>;
  };
  const before: Files = Object.fromEntries(manifest.bookFiles.map((n) => [n, bytes(`programs/sccv/book/${n}`)]));
  const after = structuredClone(before);
  for (const [name, ranges] of Object.entries(save.changes)) {
    for (const [at, hex] of ranges) {
      const now = Buffer.from(hex, 'hex');
      const file = new Uint8Array(Math.max(after[name]!.length, at + now.length));
      file.set(after[name]!);
      file.set(now, at);
      after[name] = file;
    }
  }
  const request = CloudJob.parse({
    ...parsed('packages/contract/recorded/requests/add.json').value, values: without(save.run.values), formId: map.formId, formVersion: map.version,
  });
  const draft = ReceiptDraft.parse({
    kind: 'add', place: 'cloud', jobId: request.id, parentRev: 0, sha: save.sha, ms: save.run.ms, file: map.file,
    otherFilesChanged: Object.keys(save.changes).filter((n) => n !== map.file),
    changedRowKey: save.key, fileRowKey: save.key, screenRowKey: save.key, rowsBefore: save.rows, rowsAfter: save.rows + 1, oldRowsSame: true,
    asked: without(save.run.values), found: without(save.run.values), screenReadback: without(save.run.again), askedBytes: without(save.fields), foundBytes: without(save.fields),
    notSeenOnScreen: [], reopenedSame: true,
  });
  const held: Held = {
    request, requestHash: 'ab'.repeat(32), mapVersion: map.version, manifest, map, fields: form.fields, parentRev: 0, parentSha: save.parent,
    parentObject: objectOf(request.shopId, save.parent), parentObjectVersion: 'v0', rowVersion: null, target: null,
  };
  return { held, draft, before, after };
}

/** The program wrote this day into the new row. */
export const machineDays = { start: '20261231', end: '20261231' };

/** A database and a store that only remember. What the machine says goes in as a real request would. */
export function bench(rust: Rust, { held, draft, before, after }: ReturnType<typeof savedCustomer>) {
  const store = new Map<string, Uint8Array>([[held.parentObject, pack(before)], [objectOf(held.request.shopId, draft.sha), pack(after)]]);
  const said: { name: string; args: Record<string, unknown> }[] = [];
  const call: Call = async (name, args) => {
    said.push({ name, args });
    return name === 'check_job' ? held : { ok: (args.verdict as { ok: boolean }).ok };
  };
  const tools: Tools = {
    rust, call, key: async () => 'the key of the checker',
    read: async (object, version) => {
      const found = store.get(object);
      return found ? { ...unpack(found), object, version: version ?? 'v1' } : null;
    },
  };
  const ask = { shopId: held.request.shopId, fence: 3, secret: '5'.repeat(64), runner: 1, jobId: held.request.id, attempt: 1, draft, evidence: null, machineDays };
  const post = (body: unknown = ask): WebEvent => ({ body: JSON.stringify(body), requestContext: { http: { method: 'POST' } } });
  const verdict = () => said.find((x) => x.name === 'write_check')?.args.verdict as Record<string, unknown> | undefined;
  return { store, said, tools, ask, post, verdict };
}
