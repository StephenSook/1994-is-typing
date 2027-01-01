// Everything of the old computer: the room, the bar, the glass, the windows and the line to the phone. Loaded after the phone's form.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Bones } from '../app/Bones';
import { Guard } from '../app/Guard';
import { useClock } from '../app/useClock';
import type { OldScreenView } from '../look/crt';
import { Office } from '../look/desktop/Office';
import { useWindows, type WindowId } from '../look/desktop/windows';
import type { ThemeKey } from '../look/desktop/themes';
import { handOver } from '../app/download';
import { isEmpty } from '../app/entry';
import { boxNow, practising, savedBy, settled, type NowStore } from '../app/now';
import type { PhoneModel } from '../app/usePhone';
import { useSounds } from '../app/useSounds';
import { direction } from '../words';
import { useWords } from '../words/use';
import { Bar } from './Bar';
import { Hand } from './Hand';
import { machineOf, silence } from './machine';
import { ForgetQuestion, PowerQuestion } from './Question';
import type { RoomViewProps } from './RoomView';
import { Thread } from './Thread';
import type { DeskActs, DeskState } from './types';
import { useKeys } from './useKeys';
import { BAR, COLUMN, roomFor, roomHeight, slabOf, type Layout } from './useSize';
import './desk.css';

const RoomView = lazy(() => import('./RoomView'));
const UnderRoom = lazy(() => import('./UnderRoom'));

export interface DeskProps extends Pick<DeskState, 'now' | 'form' | 'program'> {
  /** The element that holds the old computer and the phone. */
  root: RefObject<HTMLElement | null>;
  phone: PhoneModel;
  store: NowStore;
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
}

export default function Desk(p: DeskProps) {
  const { now, form, root, layout, width, height, phone, night, onNight, onSit } = p;
  const { on: sound, set: onSound, play } = useSounds(p.store);
  const { run, unsent } = phone;
  const machine = machineOf(now);
  const boxKey = boxNow(now)?.key;
  const onBell = () => { if (!phone.entry && isEmpty(phone.draft)) phone.useExample(); };
  // As the phone says it: another entry only when nothing of the last one is open. After a refusal the words are still needed.
  const done = phone.job && (phone.sample ? settled(phone.job) : !!savedBy(now, phone.job) || phone.job.state === 'undone');
  const onAnother = done ? phone.another : undefined;
  const keyboard = now.page?.keyboard;
  const mine = keyboard?.holder === 'person' && keyboard.mine;
  const runs = now.sees && now.link === 'open' && machine === 'on';
  const ready = !practising(now) && runs;
  const act: DeskActs = {
    practise: phone.practise,
    forget: { run: () => void phone.forget(), unsent },
    ...(now.practice === 'open' && { download: (file: string) => void run(async (l) => { const found = l.files?.().find(([name]) => name === file); if (found) handOver(...found); }) }),
    ...((ready || (runs && now.practice === 'open')) && { cut: () => void run((l) => l.cut()) }),
    ...(ready && { restore: (rev: number) => void run((l) => l.restore(rev)) }),
    ...(ready && !mine && { take: () => void run((l) => l.takeKeyboard()) }),
    ...(mine && { give: () => void run(async (l) => l.giveKeyboard()), press: (key) => void run(async (l) => l.press(key)) }),
  };
  const [deskView, setDeskView] = useState<OldScreenView | null>(null);
  const [roomView, setRoomView] = useState<OldScreenView | null>(null);
  const [there, setThere] = useState<'desk' | 'screen'>('desk');
  const [noRoom, setNoRoom] = useState(false);
  const [asking, setAsking] = useState<'power' | 'forget'>();
  const [menu, setMenu] = useState<string>();
  const [letterKeys, setLetterKeys] = useState(true);
  const windows = useWindows(width - COLUMN[slabOf(width, height) ?? 'flat'], height - BAR, direction(useWords().lang) === 'rtl');
  // The clock runs only while there is a picture that can grow old.
  const silentFor = silence(now, useClock(machine === 'on' ? now.page?.lastSignal : undefined));
  const box = useMemo(() => (machine === 'on' ? form.fields.find((f) => f.key === boxKey)?.box.at : undefined), [form, boxKey, machine]);
  const state: DeskState = { now, form, program: p.program, old: phone.old, machine, box, boxKey: box && boxKey, silentFor, act };

  const room = noRoom ? null : roomFor(width, height);
  const standing = layout === 'room' || layout === 'stack';
  const sit = () => onSit(true);
  const stand = room && !standing ? () => { act.give?.(); onSit(false); } : undefined;
  useKeys(letterKeys, {
    m: () => onSound(!sound),
    // The colours belong to the desktop, so from the room the way leads there first. A phone has no such menu.
    t: () => { if (layout === 'phone') return; if (standing) sit(); setMenu('look'); },
    n: () => onAnother?.(),
    z: () => { if (standing) sit(); else stand?.(); },
    Escape: () => stand?.(),
  });
  useFocusOnMove(root, standing);

  const open = (id: WindowId) => { if (standing) sit(); windows.open(id); };
  const onCut = act.cut && (() => setAsking('power'));
  const shared: Omit<RoomViewProps, 'width' | 'height' | 'standing'> = { state, night, onNight, sound, onSound, onSit: sit, onCut, onOpen: open, onBell, play };
  const bar = (sitter?: ReactNode) => (
    <Bar
      sitter={sitter} layout={layout} windows={windows} theme={p.theme} onTheme={p.onTheme} sound={sound} onSound={onSound} letterKeys={letterKeys} onLetterKeys={setLetterKeys}
      night={night} onNight={onNight} onStand={stand} menu={menu} onMenu={setMenu} onTake={act.take} onCut={onCut} onForget={act.forget && (() => setAsking('forget'))}
      onBell={() => { play('bell'); onBell(); }} onAnother={onAnother}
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
      <Thread root={root} view={standing ? roomView : deskView} picture={now.page?.screen} box={box} name={box && boxKey} way={layout === 'phone' || layout === 'stack' ? 'down' : 'across'} dark={machine === 'off'} />
      {asking === 'power' && <PowerQuestion onNo={() => setAsking(undefined)} onYes={() => { setAsking(undefined); act.cut?.(); }} />}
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
