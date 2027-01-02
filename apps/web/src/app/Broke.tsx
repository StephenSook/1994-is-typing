import { useState, type ReactNode } from 'react';
import type { Said } from '../words/use';
import { Guard } from './Guard';

interface Props {
  t: Said['t'];
  /** Called once when it breaks. False: what the person typed is not kept, and they read that. */
  keep?: () => boolean;
  /** How the next try begins. */
  again?: () => void;
  /** The look of this page, and what it says before the sentence. */
  look?: string;
  first?: string;
  children: ReactNode;
}

/** The page, or one sentence and the way back when it breaks while it is drawn. A white page would take away what the person typed, and say nothing. */
export function OrBroke({ t, keep = () => true, again = () => location.reload(), look = 'ph other-tab', first, children }: Props) {
  const [kept, setKept] = useState(true);
  return (
    <Guard onBreak={() => setKept(keep())} instead={
      <main className={look}>
        <p role="alert">{first && <><strong>{first}</strong> </>}{t('didNotWork')}{!kept && <> {t('phoneFull')}</>}</p>
        <button type="button" className="ph-main" onClick={again}>{t('buttonReload')}</button>
      </main>
    }>{children}</Guard>
  );
}
