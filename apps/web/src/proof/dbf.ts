import type { Diff } from '@1994/contract';
import { compare, decode } from '../local/checker/web.js';
import { maxBytes, maxCells, smaller, storageTable, wrongFile } from './limits';

const file = 'TABLE.DBF';

// The checker needs a key column. Use the first field name, never the visitor's file name.
function firstColumn(bytes: Uint8Array) {
  const field = bytes.subarray(32, 43);
  const end = field.indexOf(0);
  return decode(storageTable, end < 0 ? field : field.subarray(0, end)).replace(/ +$/, '');
}

function tooManyCells(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rows = view.getUint32(4, true);
  const columns = Math.floor((view.getUint16(8, true) - 33) / 32);
  return rows * Math.max(1, columns) > maxCells;
}

export function compareFiles(before: Uint8Array, after: Uint8Array): string {
  if (before.length < 65 || after.length < 65) return wrongFile;
  if ([before, after].some(b => b.length > maxBytes || tooManyCells(b))) return smaller;
  try {
    const meta = {
      storageTable,
      tables: [{ file, reader: 'dbf', keyColumn: firstColumn(before) }],
      parent: [[file, before.length]], files: [[file, after.length]],
      allowed: [{ file, kind: 'header', note: 'DBF date and record count' }],
    };
    const bytes = new Uint8Array(before.length + after.length);
    bytes.set(before);
    bytes.set(after, before.length);
    const { Ok: diff } = JSON.parse(compare(JSON.stringify(meta), bytes)) as { Ok?: Diff };
    if (!diff || diff.refused.some(r => r.why === 'the table layout changed')) return wrongFile;
    const rows = diff.rowsBefore + ' live rows before, ' + diff.rowsAfter + ' after. ';
    const counts = diff.added.length + ' added, ' + diff.changed.length + ' changed, ' + diff.deleted.length + ' deleted.';
    const warning = diff.refused.length ? ' The checker flagged other changes. Check the original files.' : '';
    return rows + counts + (diff.side.length ? ' Header changed.' : '') + warning;
  } catch {
    return wrongFile;
  }
}
