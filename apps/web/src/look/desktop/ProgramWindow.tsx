import { useEffect, useRef } from 'react';
import type { OldScreenProps, OldScreenView } from '../crt';
import { OldComputer } from '../../desk/OldComputer';
import { OldKeys } from '../../desk/OldKeys';
import type { DeskState } from '../../desk/types';
import { useOffer } from '../../desk/useOffer';
import { useSize } from '../../desk/useSize';
import { whatNow } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import { ByteStrip } from './ByteStrip';

/** The old program itself, and under it one line on what it does now. */
export function ProgramWindow({ state, zoom, onView }: { state: DeskState; zoom?: OldScreenProps['zoom']; onView?: (view: OldScreenView | null) => void }) {
  const { t } = useWords();
  const [, height] = useSize();
  const { now, act, form, machine } = state;
  const offered = useOffer(state);
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const take = useRef<HTMLButtonElement>(null);
  const had = useRef(mine);
  // The keys go away when the old keyboard is given back. If they had the focus, it goes to the button that stands there now.
  useEffect(() => {
    if (had.current && !mine && (!document.activeElement || document.activeElement === document.body)) take.current?.focus();
    had.current = mine;
  }, [mine]);
  const bytes = machine === 'on' && now.sees ? now.page?.bytes : undefined;
  const jobs = [...(now.page?.jobs.values() ?? [])];
  // While nothing runs the changed file says more than "nothing to type". The words stay for people who listen.
  const rests = !!bytes && now.link === 'open' && !jobs.some((j) => j.state === 'waiting' || j.state === 'typing' || j.state === 'checking');
  return (
    <div className="program" tabIndex={zoom && height < 620 ? 0 : undefined}>
      <div className="program-glass"><OldComputer state={state} zoom={zoom} onView={onView} /></div>
      {/* When there is no computer, or none that answers, the glass itself says why. */}
      {machine === 'none' || offered ? null : mine && act.press ? <OldKeys state={state} /> : (
        <div className="program-foot">
          <p role="status" className={rests ? 'sr-only' : undefined}>{whatNow(state, t)}</p>
          {/* Without bytes nobody looked into the file, and that is not the same as a file that did not change. So nothing is said of it. */}
          {rests && <ByteStrip bytes={bytes} table={form.text.storage.table} />}
          {act.take && <button type="button" ref={take} className="win-button" onClick={act.take}>{t('buttonTake')}</button>}
        </div>
      )}
    </div>
  );
}
