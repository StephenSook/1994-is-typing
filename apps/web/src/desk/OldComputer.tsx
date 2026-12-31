import type { OldScreenProps, OldScreenView } from '../look/crt';
import { useClock } from '../app/useClock';
import { useWords } from '../words/use';
import { OldGlass } from './OldGlass';
import type { DeskState } from './types';
import { WakeCard } from './WakeCard';
import { whyNone } from './whatNow';

interface Props extends Pick<OldScreenProps, 'glass' | 'zoom' | 'follow'> {
  state: DeskState;
  onView?: (view: OldScreenView | null) => void;
}

/** The old computer's glass in every place where it stands: the room, the desk and the phone. */
export function OldComputer({ state, onView, ...look }: Props) {
  const { t } = useWords();
  const { now, machine, form, silentFor } = state;
  const seconds = useClock(machine === 'starting' ? now.askedAt : undefined);
  const silent = machine === 'on' ? silentFor : undefined;
  return (
    <OldGlass
      {...look} label={t('windowProgram')} lang={form.oldLanguage} picture={now.page?.screen} box={machine === 'on' ? state.box : undefined} dark={machine === 'off'} canCopy onView={onView}
      silentFor={silent} silentWords={silent === undefined ? undefined : t('silent', { count: Math.floor(silent / 1000) })}
    >
      {machine === 'starting' ? <WakeCard now={now} seconds={seconds} /> : machine === 'none' ? <p className="old-none" role="status">{whyNone(state, t)}</p> : undefined}
    </OldGlass>
  );
}
