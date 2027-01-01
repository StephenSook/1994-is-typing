// Everything of the old computer: the room, the bar, the glass, the windows and the line to the phone. Loaded after the phone's form.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Bones } from '../app/Bones';
import { Guard } from '../app/Guard';
import { practising } from '../app/now';
import { useClock } from '../app/useClock';
import type { OldScreenView } from '../look/crt';
import { Office } from '../look/desktop/Office';
import { useWindows, type WindowId } from '../look/desktop/windows';
import type { ThemeKey } from '../look/desktop/themes';
import type { SoundName } from '../look/sound';
import { direction } from '../words';
import '../words/rest';
import { useWords } from '../words/use';
import { Bar } from './Bar';
import { Hand } from './Hand';
import { machineOf, silence } from './machine';
import { ForgetQuestion, PowerQuestion, Question } from './Question';
import type { RoomViewProps } from './RoomView';
import { Thread } from './Thread';
import type { DeskActs, DeskState } from './types';
import { useKeys } from './useKeys';
import { BAR, COLUMN, roomFor, roomHeight, slabOf, type Layout } from './useSize';
import './desk.css';

const RoomView = lazy(() => import('./RoomView'));
const UnderRoom = lazy(() => import('./UnderRoom'));
const Watch = lazy(() => import('./history/Watch'));
const CutQuestion = lazy(() => import('./history/CutQuestion'));

export interface DeskProps extends Pick<DeskState, 'now' | 'form' | 'program' | 'old' | 'boxKey'> {
  /** The element that holds the old computer and the phone. */
  root: RefObject<HTMLElement | null>;
  act: DeskActs;
  layout: Layout;
  width: number;
  height: number;
  /** To the old computer, or back to the room. */
  onSit: (sitting: boolean) => void;
  /** The place under the form on a phone. */
  under: HTMLElement | null;
  theme: ThemeKey;
  onTheme: (theme: ThemeKey) => void;
  night: boolean;
  onNight: (on: boolean) => void;
  sound: boolean;
  onSound: (on: boolean) => void;
  play: (name: SoundName) => void;
  onBell: () => void;
  /** Another entry. Missing while the last one is still on its way, or when nothing was sent. */
  onAnother?: () => void;
}

export default function Desk(p: DeskProps) {
  const { now, form, root, layout, width, height, act, night, onNight, sound, onSound, play, onSit } = p;
  const [deskView, setDeskView] = useState<OldScreenView | null>(null);
  const [roomView, setRoomView] = useState<OldScreenView | null>(null);
  const [there, setThere] = useState<'desk' | 'screen'>('desk');
  const [noRoom, setNoRoom] = useState(false);
  /** The question about the power is about the computer of one shop. */
  const [asking, setAsking] = useState<'forget' | { shopId?: string }>();
  const shopId = now.shopId ?? now.page?.shopId;
  const [menu, setMenu] = useState<string>();
  const [letterKeys, setLetterKeys] = useState(true);
  const { t, lang } = useWords();
  const windows = useWindows(width - COLUMN[slabOf(width, height) ?? 'flat'], height - BAR, direction(lang) === 'rtl');
  const machine = machineOf(now);
  // The clock runs only while there is a picture that can grow old.
  const silentFor = silence(now, useClock(machine === 'on' ? now.page?.lastSignal : undefined));
  const box = useMemo(() => (machine === 'on' ? form.fields.find((f) => f.key === p.boxKey)?.box.at : undefined), [form, p.boxKey, machine]);
  const state: DeskState = { now, form, program: p.program, old: p.old, machine, box, boxKey: box && p.boxKey, silentFor, act };

  const room = noRoom ? null : roomFor(width, height);
  const standing = layout === 'room' || layout === 'stack';
  const sit = () => onSit(true);
  const stand = room && !standing ? () => { act.give?.(); onSit(false); } : undefined;
  useKeys(letterKeys, {
    m: () => onSound(!sound),
    // The colours belong to the desktop, so from the room the way leads there first. A phone has no such menu.
    t: () => { if (layout === 'phone') return; if (standing) sit(); setMenu('look'); },
    n: () => p.onAnother?.(),
    z: () => { if (standing) sit(); else stand?.(); },
    Escape: () => stand?.(),
  });
  useFocusOnMove(root, standing);

  const open = (id: WindowId) => { if (standing) sit(); windows.open(id); };
  const leave = () => setAsking(undefined);
  const cut: DeskActs['cut'] = (when, jobId) => { leave(); act.cut?.(when, jobId); };
  // The practice copy knows one moment. The same question stands in while the one with the moments is loading.
  const plainCut = <PowerQuestion waits={!act.cut} onNo={leave} onYes={() => cut()} />;
  const onCut = act.cut && (() => setAsking({ shopId }));
  const shared: Omit<RoomViewProps, 'width' | 'height' | 'standing'> = { state, night, onNight, sound, onSound, onSit: sit, onCut, onOpen: open, onBell: p.onBell, play };
  const bar = (sitter?: ReactNode) => (
    <Bar
      sitter={sitter} layout={layout} windows={windows} theme={p.theme} onTheme={p.onTheme} sound={sound} onSound={onSound} letterKeys={letterKeys} onLetterKeys={setLetterKeys}
      night={night} onNight={onNight} onStand={stand} menu={menu} onMenu={setMenu} onTake={act.take} onCut={onCut} onForget={act.forget && (() => setAsking('forget'))}
      onBell={() => { play('bell'); p.onBell(); }} onAnother={p.onAnother}
    />
  );
  const purr = () => play('purr');
  return (
    <>
      {room && (
        // Without its room the page is still whole: the visitor sits at the old computer at once.
        <Guard instead={null} onBreak={() => { setNoRoom(true); onSit(true); }}>
          <Suspense fallback={standing && <Bones layout={layout} now={now} />}>
            <RoomView
              {...shared} root={root} width={width} height={room === 'stack' ? roomHeight(height) : height} standing={standing} away={!standing && there === 'screen'}
              onThere={setThere} onView={setRoomView}
            />
          </Suspense>
        </Guard>
      )}
      {layout === 'phone' && <Hand state={state} bar={bar} width={width} onView={setDeskView} onPet={purr} windows={windows} />}
      {layout === 'flat' && <>{bar()}<Office state={state} windows={windows} onView={setDeskView} onPet={purr} /></>}
      <Thread root={root} view={standing ? roomView : deskView} picture={now.page?.screen} box={box} name={box && p.boxKey} way={layout === 'phone' || layout === 'stack' ? 'down' : 'across'} dark={machine === 'off'} />
      <Guard instead={null}><Suspense><Watch state={state} layout={layout} /></Suspense></Guard>
      {typeof asking === 'object' && (asking.shopId !== shopId ? <Question title={t('confirmCut')} line={t('droppedHint')} no={t('buttonLeave')} onNo={leave} /> : <Guard instead={plainCut}><Suspense fallback={plainCut}>{practising(now) ? plainCut : <CutQuestion now={now} waits={!act.cut} onNo={leave} onYes={cut} />}</Suspense></Guard>)}
      {asking === 'forget' && act.forget && <ForgetQuestion unsent={act.forget.unsent} onNo={() => setAsking(undefined)} onYes={() => { setAsking(undefined); act.forget!.run(); }} />}
      {layout === 'phone' && !room && p.under && createPortal(<Guard instead={null}><Suspense><UnderRoom {...shared} width={width} onSit={() => scrollTo({ top: 0, behavior: 'smooth' })} /></Suspense></Guard>, p.under)}
    </>
  );
}

/** The button that was pressed is gone after a move, so the keyboard goes to the one that leads back. */
function useFocusOnMove(root: RefObject<HTMLElement | null>, standing: boolean) {
  const last = useRef(standing);
  useEffect(() => {
    if (last.current === standing) return;
    last.current = standing;
    const has = document.activeElement;
    if (has && has !== document.body && !has.closest('[inert]')) return;
    root.current?.querySelector<HTMLElement>(standing ? '[data-tape="sit"]' : '.bar-stand')?.focus({ preventScroll: true });
  }, [root, standing]);
}
