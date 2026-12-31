import { useState } from 'react';
import type { ShopCopy } from '../../desk/types';

const change = (copy: ShopCopy) => {
  if (copy.rowsBefore === undefined || copy.rowsAfter === undefined) return '';
  const n = copy.rowsAfter - copy.rowsBefore;
  return copy.kind === 'edit' ? '1 changed' : n > 0 ? `+${n}` : String(n);
};

/** Every saved entry made a full copy of the shop's files. Any of them can be put back. */
export function FilesWindow({ copies, onDownload, onRestore }: { copies: readonly ShopCopy[]; onDownload?: (rev: number) => void; onRestore?: (rev: number) => void }) {
  const [picked, setPicked] = useState<number>();
  const rev = copies.some((c) => c.rev === picked) ? picked! : copies[0]?.rev;
  if (rev === undefined) return <p className="win-empty">No copies yet. The first saved entry makes one.</p>;
  return (
    <>
      <div className="copies-scroll">
        <table className="copies">
          <thead><tr><th>Copy</th><th>Sent from</th><th>Rows</th><th><span className="sr-only">Change</span></th></tr></thead>
          <tbody>
            {copies.map((copy) => (
              <tr key={copy.rev} data-picked={copy.rev === rev || undefined}>
                <td><label><input type="radio" name="copy" checked={copy.rev === rev} onChange={() => setPicked(copy.rev)} />{copy.rev}</label></td>
                <td>{copy.device}</td><td>{copy.rowsAfter ?? ''}</td><td>{change(copy)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="win-buttons">
        {onDownload && <button type="button" onClick={() => onDownload(rev)}>Download</button>}
        {onRestore && <button type="button" disabled={rev === copies[0]?.rev} onClick={() => onRestore(rev)}>Put it back</button>}
      </div>
    </>
  );
}
