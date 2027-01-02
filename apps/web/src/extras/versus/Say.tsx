import type { Words } from './words';

/** What the person has to do, and a button for the next step. Nothing says a step before somebody asks. */
export function Say({ words: t, hint, on, onHelp }: { words: Words['t']; hint?: string; on: boolean; onHelp: () => void }) {
  return (
    <div className="vs-say">
      <p className={hint ? 'vs-guide' : 'vs-goal'} role="status">{hint || t('goal')}</p>
      {/* The cursor stays in its box. While a step is shown the button waits, and does not lose the keyboard. */}
      <button type="button" className="vs-quiet" aria-disabled={!on || !!hint} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={() => { if (on && !hint) onHelp(); }}>{t('help')}</button>
    </div>
  );
}
