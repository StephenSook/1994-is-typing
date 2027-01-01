import { lazy, Suspense, useCallback, useState } from 'react';
import { practising } from '../../app/now';
import { usePurr } from '../../desk/Purr';
import type { DeskState } from '../../desk/types';
import { unseen } from '../../desk/whatNow';
import { useWords } from '../../words/use';
import type { OldScreenView } from '../crt';
import { Inside } from './Inside';
import { PixelPicture } from './PixelPicture';
import { emptyDesk, useIdle } from './idle';
import { Window } from './Window';
import type { useWindows, WindowId } from './windows';
import { WINDOW_IDS, WINDOWS } from './windows';
import './office.css';

const Saver = lazy(() => import('./Saver'));

interface Props { state: DeskState; windows: ReturnType<typeof useWindows>; onView: (view: OldScreenView | null) => void; onPet?: () => void }

/** The desk of the old computer: icons, and windows that can be moved, stacked and closed. */
export function Office({ state, windows, onView, onPet }: Props) {
  const { t } = useWords();
  const [full, setFull] = useState(true);
  const [pet, purr] = usePurr(onPet);
  const { stack, front, asked, spotOf, widthOf, open, openerOf, close, toFront, move } = windows;
  const awake = state.machine === 'off';
  const idle = useIdle(emptyDesk(state.now, stack));
  const shut = useCallback((id: WindowId) => {
    close(id);
    // Back to what opened it. The room is out of reach from here, so for a window that was opened there it is the icon.
    const from = openerOf(id);
    const back = from?.isConnected && !from.closest('[inert]') ? from : document.querySelector<HTMLElement>(`[data-icon="${id}"]`);
    back?.focus();
  }, [close, openerOf]);
  return (
    <div className="office" data-icons={windows.icons}>
      <ul className="icons">
        {WINDOW_IDS.map((id) => (
          <li key={id}>
            <button type="button" data-icon={id} aria-pressed={stack.includes(id)} onClick={() => open(id)}>
              <PixelPicture name={id === 'trash' && full ? 'trashFull' : WINDOWS[id].icon} size={3} /><span>{t(WINDOWS[id].title)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Kept in one order on the page, so the Tab key does not jump when a window comes to the front. */}
      {WINDOW_IDS.filter((id) => stack.includes(id)).map((id) => (
        <Window
          key={id} id={id} title={t(id === 'program' && practising(state.now) ? 'practiceCopy' : WINDOWS[id].title)} spot={spotOf(id)} width={widthOf(id)} order={stack.indexOf(id) + 1} room={windows.height - spotOf(id).y - 48} front={front === id} keeps={unseen(state.now)} asked={asked?.id === id ? asked : undefined} onFront={toFront} onMove={move} onClose={shut}
          sitter={id === 'program' && <button type="button" className="win-cat" aria-label={t('cat')} onClick={pet}><PixelPicture name={awake ? 'catAwake' : 'cat'} size={3} />{purr}</button>}
        >
          <Inside id={id} state={state} zoom={windows.zoom} onFull={setFull} onView={id === 'program' ? onView : undefined} />
        </Window>
      ))}
      {idle && <Suspense><Saver width={windows.width} height={windows.height} /></Suspense>}
    </div>
  );
}
