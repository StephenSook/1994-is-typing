import { letterOf } from '../../desk/letters';
import type { FileBytes } from '../../desk/types';

/** The bytes that changed in the shop's file, each under its own letter. */
export function ByteStrip({ bytes }: { bytes?: FileBytes }) {
  if (!bytes) return <p className="bytes-none">The file has not changed.</p>;
  const all = bytes.hex.match(/../g) ?? [];
  const pairs = all.slice(0, 13);
  return (
    <figure className="bytes" aria-label={`Changed in ${bytes.file}: ${all.map((p) => letterOf(parseInt(p, 16))).join('')}`}>
      <figcaption>{bytes.file}</figcaption>
      <div className="bytes-row" aria-hidden="true">{pairs.map((pair, i) => <span key={i}><b>{letterOf(parseInt(pair, 16))}</b><i>{pair}</i></span>)}</div>
      {all.length > pairs.length && <span aria-hidden="true">+{all.length - pairs.length}</span>}
    </figure>
  );
}
