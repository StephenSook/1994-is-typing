import { letterOf } from '../../desk/oldText';
import type { FileBytes } from '../../desk/types';
import { useWords } from '../../words/use';

const SHOWN = 13;

/** The bytes that changed in the shop's file, each under its own letter. */
export function ByteStrip({ bytes, table }: { bytes?: FileBytes; table: string }) {
  const { t } = useWords();
  if (!bytes) return <p className="bytes-none">{t('bytesNone')}</p>;
  const all = bytes.hex.match(/../g) ?? [];
  const pairs = all.slice(0, SHOWN);
  const letter = (pair: string) => letterOf(table, parseInt(pair, 16));
  const [before, after] = [t('bytesChanged', { file: bytes.file }), all.map(letter).join('')];
  return (
    <figure className="bytes" aria-label={`${before}: ${after} (${all.join(' ')})`} dir="ltr">
      <figcaption>{bytes.file}</figcaption>
      <div className="bytes-row" aria-hidden="true">{pairs.map((pair, i) => <span key={i}><b>{letter(pair)}</b><i>{pair}</i></span>)}</div>
      {all.length > pairs.length && <span aria-hidden="true">+{all.length - pairs.length}</span>}
    </figure>
  );
}
