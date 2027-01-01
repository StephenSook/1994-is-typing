/**
 * What the database gets for one old program, as the argument of `private.put_program`: its manifest, form and map, and the book that a new shop starts with.
 *   node functions/shared/seed.ts sccv            prints the JSON
 *   node functions/shared/seed.ts sccv start.bin  also writes the packed book, which goes into the store under `start.object`
 * The records come from our own reader of the files, the same one that the checker uses. It needs `make wasm`.
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { bookSha, pack } from './src/copy.ts';

interface Rust { records(meta: string, bytes: Uint8Array): string }

const root = new URL('../../', import.meta.url);
const [id, out] = process.argv.slice(2);
if (!id || !/^[a-z0-9_-]+$/.test(id)) throw Error('which program');
const read = (name: string) => new Uint8Array(readFileSync(new URL(`programs/${id}/${name}`, root)));
const json = (name: string) => JSON.parse(Buffer.from(read(name)).toString());
const [manifest, form, map] = ['manifest.json', 'form.json', 'map.json'].map(json);

const rust = createRequire(import.meta.url)('../../crates/web/pkg-node/web.js') as Rust;
const names = [...(manifest.bookFiles as string[])].sort();
const files = Object.fromEntries(names.map((n) => [n, read(`book/${n}`)]));
const meta = JSON.stringify({ tables: manifest.tables, storageTable: map.text.storage.table, files: names.map((n) => [n, files[n]!.length]), map });
const bytes = new Uint8Array(Buffer.concat(names.map((n) => files[n]!)));
const got = JSON.parse(rust.records(meta, bytes));
// A book with a broken index is refused here. Nobody may start with one.
if (got.Err) throw Error(`this book cannot be read: ${JSON.stringify(got.Err)}`);
const records = (got.Ok as { formId: string; key: string; values: Record<string, string>; unread?: string[] }[]).map(({ unread, ...r }) => {
  if (unread) throw Error(`record ${r.key} has boxes that nobody can read: ${unread.join()}`);
  return r;
});
if (out) writeFileSync(out, pack(files));
process.stdout.write(`${JSON.stringify({ manifest, form, map, start: { sha: bookSha(files), object: `programs/${id}/start`, records } })}\n`);
