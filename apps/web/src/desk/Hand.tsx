import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import type { OldScreenView } from '../look/crt';
import { Inside } from '../look/desktop/Inside';
import { PixelPicture } from '../look/desktop/PixelPicture';
import { WINDOWS, type useWindows } from '../look/desktop/windows';
import { useWords } from '../words/use';
import { lastBox } from './lastBox';
import { OldComputer } from './OldComputer';
import { OldKeys } from './OldKeys';
import { usePurr } from './Purr';
import { Sheet } from './Sheet';
import type { DeskState } from './types';

/** Letters of 8 pixels need two display pixels for each half one, so the small whole picture is only for sharp displays. */
const SMALL_ROWS = 12;

interface Props {
  state: DeskState;
  bar: (sitter: ReactNode, desk: RefObject<HTMLButtonElement | null>) => ReactNode;
  width: number;
  windows: ReturnType<typeof useWindows>;
  onView: (view: OldScreenView | null) => void;
  onPet?: () => void;
}

/** On a phone: a strip of the old screen above the form. The windows open as whole pages. */
export function Hand({ state, bar, width, windows, onView, onPet }: Props) {
  const { t } = useWords();
  const [pet, purr] = usePurr(onPet);
  const { machine, box, act } = state;
  const whole = width >= 656;
  const sharp = devicePixelRatio >= 2;
  const at = box ? undefined : lastBox(state.now, state.form);
  const near = at && { row: at[0], col: at[1], length: at[2] };
  const small = !whole && !box && sharp;
  const mine = state.now.page?.keyboard?.holder === 'person' && state.now.page.keyboard.mine;
  const desk = useRef<HTMLButtonElement>(null);
  const had = useRef(mine);
  useEffect(() => {
    if (had.current && !mine && (!document.activeElement || document.activeElement === document.body)) desk.current?.focus();
    had.current = mine;
  }, [mine]);
  const sheet = windows.asked && windows.stack.includes(windows.asked.id) ? windows.asked.id : undefined;
  const off = machine === 'off';
  return (
    <>
      {bar(<button type="button" className="bar-cat" aria-label={t('cat')} onClick={pet}><PixelPicture name={off ? 'catAwake' : 'cat'} size={2} />{purr}</button>, desk)}
      <section className="strip" aria-label={t('computer')} data-whole={whole || undefined}>
        <div className="strip-glass">
          <OldComputer state={state} zoom={small ? 0.5 : 1} follow={whole || small ? null : { rows: SMALL_ROWS, near }} onView={onView} />
        </div>
        {mine && act.press && <OldKeys state={state} />}
      </section>
      {sheet && <Sheet title={t(WINDOWS[sheet].title)} onClose={() => windows.close(sheet)}><Inside id={sheet} state={state} /></Sheet>}
    </>
  );
}
