import { letterOf } from '../desk/oldText';
import { given } from './given';
import type { Cell, State } from './state';
import type { Words } from './words';

/** The new record as it lies in the old file, one place for each byte. Before anything is known, all of it is grey. */
export function FileView({ s, words: { t }, open }: { s: State; words: Words; open?: string }) {
  const { file, understood, settled } = s;
  const cells: Cell[] = file?.cells ?? [];
  return (
    <section className="file" aria-labelledby="h-file">
      <h2 id="h-file">{t('file', { file: file?.name ?? '\u2026' })}</h2>
      <div className="bytes" dir="ltr" aria-hidden="true" data-open={open !== undefined || undefined}>
        {cells.map((c, i) => (
          <span key={i} data-box={c.box} data-first={c.first || undefined} data-own={c.own || undefined} data-found={(c.box && s.found[c.box] && true) || undefined} data-lit={(c.box !== undefined && c.box === open) || undefined}>
            {c.byte === 0x20 ? '' : letterOf(given.table, c.byte)}
          </span>
        ))}
      </div>
      <p className="legend">
        {settled && understood && <b>{t('understood', { n: understood.bytes, of: understood.of })}</b>}
        {(!understood || understood.bytes < understood.of) && <span data-key="unknown">{t('unknown')}</span>}
        {settled && <span data-key="own">{t('own')}</span>}
        <span>{file && t('fileNote')}</span>
        {settled && s.boxes.filter((b) => b.column && !s.found[b.key]).map((b) => <span key={b.key}>{t('holds', { label: b.label })}</span>)}
      </p>
    </section>
  );
}
