// The checker that this site ships, over a real save of each program. What it gives back has to be what the contract says about that save.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { ReceiptDraft, type FormMap, type ProgramManifest, type Vals } from '@1994/contract';
import { beforeAll, expect, it } from 'vitest';
import { check, initSync } from '../../src/local/checker/web.js';

type Files = [name: string, bytes: Uint8Array][];
interface Save { run: { values: Vals; again: Vals; ms: number }; rows: number; key: string; parent: string; sha: string; fields: Vals; changes: Record<string, [at: number, hex: string][]> }

const ROOT = join(import.meta.dirname, '../../../..');
const json = <T>(path: string) => JSON.parse(readFileSync(join(ROOT, path), 'utf8')) as T;
const { cases } = json<{ cases: { name: string; value: ReceiptDraft }[] }>('packages/contract/recorded/drafts.json');
const { value: request } = json<{ value: object }>('packages/contract/recorded/requests/add.json');
/** The day on which all of them were captured. */
const DAY = '20261231';

beforeAll(() => { initSync({ module: gunzipSync(readFileSync(join(ROOT, 'apps/web/src/local/checker/web_bg.wasm.pack'))) }); });

/** The question about a captured save: its changed parts go onto the clean book. */
function question(id: string, recorded: ReceiptDraft) {
  const at = `programs/${id.split('-')[0]}`;
  const map = json<FormMap>(`${at}/map.json`);
  const { tables, bookFiles } = json<ProgramManifest>(`${at}/manifest.json`);
  const save = json<Save>(`crates/check/tests/saves/${id}.json`);
  const before: Files = bookFiles.map((name) => [name, readFileSync(join(ROOT, at, 'book', name))]);
  const after: Files = before.map(([name, old]) => {
    const parts = (save.changes[name] ?? []).map(([from, hex]) => [from, Buffer.from(hex, 'hex')] as const);
    const bytes = new Uint8Array(Math.max(old.length, ...parts.map(([from, part]) => from + part.length)));
    bytes.set(old);
    for (const [from, part] of parts) bytes.set(part, from);
    return [name, bytes];
  });
  // Nobody is asked for a number that the program picks, so it is in no request and in no list of boxes.
  const asked = (all: Vals) => Object.fromEntries(Object.entries(all).filter(([key]) => 'asked' in recorded && key in recorded.asked));
  const draft = {
    kind: 'add', place: 'cloud', jobId: '5fa9664a-42b8-4e89-b572-3596e1c9cede', parentRev: 0, sha: save.sha, ms: save.run.ms, file: map.file,
    otherFilesChanged: Object.keys(save.changes).filter((name) => name !== map.file), changedRowKey: save.key, fileRowKey: save.key, screenRowKey: save.key,
    rowsBefore: save.rows, rowsAfter: save.rows + 1, oldRowsSame: true, asked: asked(save.run.values), found: asked(save.run.values), screenReadback: asked(save.run.again),
    askedBytes: asked(save.fields), foundBytes: asked(save.fields), notSeenOnScreen: [], reopenedSame: true,
  };
  const job = { ...request, id: draft.jobId, values: draft.asked, formId: map.formId, formVersion: map.version };
  const list = (files: Files) => files.map(([name, bytes]) => [name, bytes.length]);
  const meta = {
    tables, storageTable: map.text.storage.table, parent: list(before), files: list(after),
    input: { job, map, parentRev: 0, parentSha: save.parent, machineDays: { start: DAY, end: DAY }, draft },
  };
  return { meta, bytes: Buffer.concat([...before, ...after].map(([, bytes]) => bytes)) };
}

it.each([['S.C.C.V.', 'sccv'], ['Alankar', 'alankar'], ['Camera 3', 'camera3'], ['the cash register', 'dhpos'], ['Fluxo de Caixa', 'fluxo-1']])('%s: the shipped checker gives the draft of the contract', (name, id) => {
  const recorded = cases.find((c) => c.name === `${name}, add`)!.value;
  const { meta, bytes } = question(id, recorded);
  const { Ok: answer } = JSON.parse(check(JSON.stringify(meta), bytes)) as { Ok?: { receipt: ReceiptDraft } };
  // The numbers of the job and of the revision are examples there.
  const { jobId, parentRev } = recorded;
  expect({ ...ReceiptDraft.parse(answer?.receipt), jobId, parentRev }).toEqual(recorded);
  // What the contract refuses never comes as far as the check.
  const { input } = meta;
  for (const wrong of [{ extra: false }, { ms: 2147483648 }]) {
    expect(() => check(JSON.stringify({ ...meta, input: { ...input, draft: { ...input.draft, ...wrong } } }), bytes)).toThrow(/^draft: /);
  }
});
