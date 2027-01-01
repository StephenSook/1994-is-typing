import type { Field, ReceiptView, Vals } from '@1994/contract';
import { useId, useState } from 'react';
import { useWords } from '../../words/use';
import { boxesRight, foundRight, fourChecks, seenOf, shownRight } from './checks';
import { Cross, Tick } from './marks';

/** What stands behind Saved: the checks, and each box three times. Closed until somebody wants to know. `sent` = what this phone sent. The machine fills other boxes by itself. */
export function Proof({ receipt, fields, sent }: { receipt: ReceiptView; fields: readonly Field[]; sent: Vals }) {
  const { t } = useWords();
  const [open, setOpen] = useState(false);
  const id = useId();
  const checks = fourChecks(receipt, t, fields);
  if (!checks.length) return null;
  const seen = seenOf(receipt, fields);
  const cards = receipt.kind === 'add' || receipt.kind === 'edit' ? seen.fields : [];
  return (
    <div className="checks">
      <button type="button" className="checks-open" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        <span>{t('receipt')}</span>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d={open ? 'M2.5 9 7 4.5 11.5 9' : 'M2.5 5 7 9.5 11.5 5'} /></svg>
      </button>
      <div id={id} hidden={!open}>
        <ol>{checks.map((c) => <li key={c.key} data-ok={c.ok}>{c.ok ? <Tick size={20} /> : <Cross size={20} />}<span>{c.words}</span></li>)}</ol>
        {cards.length > 0 && !receipt.hidden && (
          <>
            <p className="cards-sum">{t('boxesMatch', { found: boxesRight(seen, fields), total: cards.length })}</p>
            <ul className="cards">
              {cards.map((f) => (
                <li key={f.key}>
                  <strong>{fields.find((x) => x.key === f.key)!.label}</strong>
                  <dl>
                    {Object.hasOwn(sent, f.key) && <div><dt>{t('sent')}</dt><dd><bdi>{f.asked}</bdi></dd></div>}
                    <div data-ok={f.notSeenOnScreen || shownRight(f, fields)}><dt>{t('shown')}</dt><dd><bdi>{f.shown}</bdi></dd></div>
                    <div data-ok={foundRight(f)}><dt>{t('found')}</dt><dd><bdi>{f.found}</bdi></dd></div>
                  </dl>
                </li>
              ))}
            </ul>
          </>
        )}
        {/* In a tab of its own, so the entry and the old computer stay as they are. */}
        <a className="checks-how" href="/proof/" target="_blank" rel="noopener">{t('howKnow')}</a>
      </div>
    </div>
  );
}
