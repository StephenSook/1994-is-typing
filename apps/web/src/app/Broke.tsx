import { useState, type ReactNode } from 'react';
import type { Said } from '../words/use';
import { Guard } from './Guard';
import { keepTyped } from './typed';

/** The page, or one sentence and the way back when it breaks while it is drawn. A white page would take away what the person typed, and say nothing. */
export function OrBroke({ t, children }: { t: Said['t']; children: ReactNode }) {
  const [kept, setKept] = useState(true);
  return (
    <Guard onBreak={() => setKept(keepTyped())} instead={
      <main className="ph other-tab">
        <p role="alert">{t('didNotWork')}{!kept && <> {t('phoneFull')}</>}</p>
        <button type="button" className="ph-main" onClick={() => location.reload()}>{t('buttonReload')}</button>
      </main>
    }>{children}</Guard>
  );
}
