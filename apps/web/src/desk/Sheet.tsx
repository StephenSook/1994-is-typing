import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useWords } from '../words/use';

/** A window as a whole page, for a phone. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useWords();
  const self = useRef<HTMLElement>(null);
  useEffect(() => { const back = document.activeElement; self.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  // Tab stays inside, because the page behind is covered.
  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    if (e.key !== 'Tab') return;
    const all = [...self.current!.querySelectorAll<HTMLElement>(':is(button, input, a[href], select, textarea, [tabindex="0"]):not(:disabled, [tabindex="-1"], [hidden])')];
    const [first, last] = [all[0], all.at(-1)];
    if (e.shiftKey ? document.activeElement === first || document.activeElement === self.current : document.activeElement === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  };
  return (
    <section className="sheet" ref={self} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={keys}>
      <div className="sheet-head"><h2>{title}</h2><button type="button" onClick={onClose}>{t('buttonClose')}</button></div>
      <div className="sheet-in">{children}</div>
    </section>
  );
}
