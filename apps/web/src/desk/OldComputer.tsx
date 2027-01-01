import type { OldScreenProps, OldScreenView } from '../look/crt';
import { practising } from '../app/now';
import { useClock } from '../app/useClock';
import { PracticeOffer } from '../local/PracticeOffer';
import { direction } from '../words';
import { useWords } from '../words/use';
import { OldGlass } from './OldGlass';
import type { DeskState } from './types';
import { WakeCard } from './WakeCard';
import { useOffer } from './useOffer';
import { whyNone } from './whatNow';

interface Props extends Pick<OldScreenProps, 'glass' | 'zoom' | 'follow'> {
  state: DeskState;
  /** Too small to read. Then it only says why it is dark, and the offer stands on the larger glass of the same page. */
  tiny?: boolean;
  onView?: (view: OldScreenView | null) => void;
}

/** The old computer's glass in every place where it stands: the room, the desk and the phone. */
export function OldComputer({ state, tiny, onView, ...look }: Props) {
  const { t, lang } = useWords();
  const { now, machine, form, silentFor, act } = state;
  const seconds = useClock(machine === 'starting' ? now.askedAt : undefined);
  const offer = useOffer(state);
  const offered = !tiny && offer;
  const silent = machine === 'on' ? silentFor : undefined;
  if (!now.sees && machine === 'on') {
    return <div className="old steps" style={look.glass === 'room' ? { width: 640 * (look.zoom ?? 1) + 40, height: 400 * (look.zoom ?? 1) + 40 } : undefined}><div className="old-card" dir={direction(lang)}>
      <ul>{(['stepShop', 'stepMachine', 'stepProgram'] as const).map(key => <li key={key} data-done={key !== 'stepProgram' || undefined}>{t(key)}{key === 'stepProgram' && <span className="sr-only"> ({t('notYet')})</span>}</li>)}</ul>
    </div></div>;
  }
  return (
    <OldGlass
      {...look} label={t(practising(now) ? 'practiceCopy' : 'windowProgram')} lang={form.oldLanguage} picture={now.sees ? now.page?.screen : undefined} box={machine === 'on' ? state.box : undefined} dark={machine === 'off'} canCopy onView={onView}
      silentFor={silent} silentWords={silent === undefined ? undefined : t('silent', { count: Math.floor(silent / 1000) })}
    >
      {offered ? <PracticeOffer why={whyNone(state, t)} problem={now.practice === 'starting' || now.practice === 'open' ? undefined : now.practice} onStart={act.practise!} />
        : machine === 'starting' ? <WakeCard now={now} seconds={seconds} />
          : machine === 'none' ? <p className="old-none" role="status">{whyNone(state, t)}</p> : undefined}
    </OldGlass>
  );
}
