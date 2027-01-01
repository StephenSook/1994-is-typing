import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useWords } from '../words/use';

/** A window as a whole page, for a phone. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useWords();
  const self = useRef<HTMLElement>(null);
  useEffect(() => { const back = document.activeElement; self.current?.focus(); return () => { if (back instanceof HTMLElement) back.focus(); }; }, []);
  // Tab stays inside, because the page behind is covered.
  const keys = (e: KeyboardEvent) => {
    // A question in the sheet has moved the keyboard already, and it keeps it.
    if (e.defaultPrevented) return;
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
    if (e.key !== 'Tab') return;
    // Firefox also puts the scrolling sheet in the Tab order before its focusable contents.
    const all = [...self.current!.querySelectorAll<HTMLElement>('button, input, a[href], select, textarea, [tabindex="0"]')]
      .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
    const at = all.indexOf(e.target as HTMLElement);
    e.preventDefault();
    if (e.shiftKey) (at <= 0 ? all.at(-1) : all[at - 1])?.focus();
    else (all[at + 1] ?? all[0])?.focus();
  };
  return (
    <section className="sheet" ref={self} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={keys}>
      <div className="sheet-head"><h2>{title}</h2><button type="button" onClick={onClose}>{t('buttonClose')}</button></div>
      <div className="sheet-in">{children}</div>
    </section>
  );
}
