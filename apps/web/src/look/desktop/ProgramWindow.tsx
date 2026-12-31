import type { OldScreenProps, OldScreenView } from '../crt';
import { OldComputer } from '../../desk/OldComputer';
import { OldKeys } from '../../desk/OldKeys';
import type { DeskState } from '../../desk/types';
import { useOffer } from '../../desk/useOffer';
import { whatNow } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import { ByteStrip } from './ByteStrip';

/** The old program itself, and under it one line on what it does now. */
export function ProgramWindow({ state, zoom, onView }: { state: DeskState; zoom?: OldScreenProps['zoom']; onView?: (view: OldScreenView | null) => void }) {
  const { t } = useWords();
  const { now, act, form, machine } = state;
  const offered = useOffer(state);
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const bytes = machine === 'on' && now.sees ? now.page?.bytes : undefined;
  const jobs = [...(now.page?.jobs.values() ?? [])];
  // While nothing runs the changed file says more than "nothing to type". The words stay for people who listen.
  const rests = !!bytes && now.link === 'open' && !jobs.some((j) => j.state === 'waiting' || j.state === 'typing' || j.state === 'checking');
  return (
    <div className="program">
      <div className="program-glass"><OldComputer state={state} zoom={zoom} onView={onView} /></div>
      {/* When there is no computer, or none that answers, the glass itself says why. */}
      {machine === 'none' || offered ? null : mine && act.press ? <OldKeys state={state} /> : (
        <div className="program-foot">
          <p role="status" className={rests ? 'sr-only' : undefined}>{whatNow(state, t)}</p>
          {machine === 'on' && now.sees && (rests || !bytes) && <ByteStrip bytes={bytes} table={form.text.storage.table} />}
          {act.take && <button type="button" className="win-button" onClick={act.take}>{t('buttonTake')}</button>}
        </div>
      )}
    </div>
  );
}
