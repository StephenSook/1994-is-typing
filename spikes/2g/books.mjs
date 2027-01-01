import { readdirSync, readFileSync } from 'node:fs';
import { join, extname, basename } from 'node:path';

// Replay tests/books/generated.rs with the same random draws and the
// original tests/books/sample.rs header. Its Seed type is private to tests.
export function* generated(sample) {
  let seed = 1994;
  const draw = () => seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  for (let n = 0; n < 128; n++) {
    const files = structuredClone(sample.files);
    const dbf = files['SAMPLE.DBF'] = files['SAMPLE.DBF'].slice(0, 130);
    const fixed = files['SAMPLE.DAT'] = [72, 68];
    const count = dbf[4] = draw() % 15;
    const ids = new Set();
    for (let i = 0; i < count; i++) {
      const id = draw() % 1000;
      ids.add(id);
      const name = 'S' + String(draw() % 100000).padStart(5, '0');
      dbf.push(draw() % 5 === 1 ? 42 : 32, ...Buffer.from(String(id).padStart(3) + name + ' '.repeat(10)));
      fixed.push(id & 255, id >> 8, draw() & 255, ...Buffer.from(name), draw() & 255);
    }
    if (!(draw() & 1)) dbf.push(26);
    // The second file has no deleted places. Two records with one number are refused before any row is built.
    yield {files, twins:ids.size < count};
  }
}

// Ignore links. Keep paths and values out of reports. A DBF can carry a
// matching memo file. In the absence of a manifest use the first column.
export function* oldBooks(dir, api) {
  const entries = readdirSync(dir, {withFileTypes:true});
  for (const f of entries) {
    const path = join(dir, f.name);
    if (f.isDirectory()) yield* oldBooks(path, api);
    if (!f.isFile()) continue;
    const suffix = extname(f.name).toUpperCase();
    if (suffix === '.DAT') {
      // Without a trusted layout this should be a matching no_layout refusal.
      yield {files:{'TABLE.DAT':readFileSync(path)}, storageTable:'cp860',
        tables:[{file:'TABLE.DAT',reader:'fixed',keyColumn:'ID'}]};
      continue;
    }
    if (suffix !== '.DBF') continue;
    const bytes = readFileSync(path);
    const files = {'TABLE.DBF':bytes};
    const ext = bytes[0] === 245 ? '.FPT' : '.DBT';
    const memo = basename(f.name,extname(f.name)).toUpperCase() + ext;
    const match = entries.find(e=>e.isFile() && e.name.toUpperCase() === memo);
    if (match) files['TABLE'+ext] = readFileSync(join(dir, match.name));
    let keyColumn = '';
    for (const b of bytes.subarray(32,43)) {
      if (!b) break;
      try { keyColumn += api.decode('cp860', Uint8Array.of(b)); } catch { break; }
    }
    yield {files,storageTable:'cp860',tables:[{file:'TABLE.DBF',reader:'dbf',keyColumn:keyColumn.trimEnd()}]};
  }
}

export function packet(op, {tables, storageTable, allowed}, {parent, next, target, map, list, ...input}) {
  const bytes = [];
  function directory(files) {
    if (!files) return undefined;
    return Object.entries(files).map(([name,data])=>{
      for (const byte of data) bytes.push(byte);
      return [name,data.length];
    });
  }
  const meta = JSON.stringify({tables, storageTable, allowed, parent:directory(parent),
    files:directory(next), target:directory(target), input:op==='check' ? {...input, map, files:list} : undefined,
    map:op==='records' ? map : undefined, bookFiles:op==='records' ? list : undefined});
  return {op,meta,bytes};
}
