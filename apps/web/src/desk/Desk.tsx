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
import type { SoundName } from '../look/sound';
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
  const [asking, setAsking] = useState<'power' | 'forget'>();
  const [menu, setMenu] = useState<string>();
  const [letterKeys, setLetterKeys] = useState(true);
  const windows = useWindows(width - COLUMN[slabOf(width, height) ?? 'flat'], height - BAR, direction(useWords().lang) === 'rtl');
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
  useVisibleField(root);

  const open = (id: WindowId) => { if (standing) sit(); windows.open(id); };
  const onCut = act.cut && (() => setAsking('power'));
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

// A change of text size or window width can move the active field under
// Save without moving focus. Scroll only the form, never the whole room.
function useVisibleField(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const desk = root.current;
    const form = desk?.querySelector<HTMLElement>('.ph');
    if (!desk || !form || typeof ResizeObserver === 'undefined') return;
    const viewport = window.visualViewport;
    const show = () => {
      const box = form.getBoundingClientRect();
      if (!box.height) return;
      const footer = form.querySelector<HTMLElement>('.ph-foot');
      // Leave room for a whole control, even before the first Tab.
      const scale = form.offsetHeight / box.height;
      const available = Math.min(box.height, viewport?.height ?? innerHeight) * scale;
      const released = form.toggleAttribute('data-release', available < (footer?.offsetHeight ?? 0) + 48);
      const field = form.querySelector<HTMLElement>(':is(input, select, textarea, button, a):focus');
      if (!field) return;
      const r = field.getBoundingClientRect();
      const top = viewport?.offsetTop ?? 0;
      // On short landscape phones the form grows with its content and
      // the document scrolls. Do not change the layout between press and click.
      const onPage = box.height > (viewport?.height ?? innerHeight) && form.clientHeight === form.scrollHeight;
      const start = onPage ? top : Math.max(top, box.top);
      const end = Math.min(box.bottom, top + (viewport?.height ?? innerHeight),
        footer && !footer.contains(field) && getComputedStyle(footer).position === 'sticky' ? footer.getBoundingClientRect().top : Infinity);
      // When both edges cannot fit, always choose the same edge. Rounding
      // once in form pixels avoids oscillation at fractional zoom levels.
      const move = (released && !footer?.contains(field)) || (end - start - r.height) * scale < 1 || r.top < start
        ? Math.floor((r.top - start) * scale)
        : Math.max(0, Math.ceil((r.bottom - end) * scale));
      if (move && onPage) window.scrollBy(0, move);
      else if (move) form.scrollTop += move;
    };
    const resize = () => {
      const small = viewport && viewport.height < innerHeight && viewport.scale === 1;
      desk.toggleAttribute('data-keyboard', !!small);
      if (small) {
        desk.style.setProperty('--visible', viewport.height + 'px');
        // The short page used to scroll as a whole. Its old offset can now hide the entire form.
        if (desk.dataset.layout === 'phone' && form.matches(':focus-within')) window.scrollTo(0, 0);
      } else desk.style.removeProperty('--visible');
      show();
    };
    const observer = new ResizeObserver(show);
    const watch = () => {
      observer.disconnect();
      observer.observe(form);
      for (const child of form.children) observer.observe(child);
    };
    const changes = new MutationObserver(watch);
    changes.observe(form, { childList: true });
    watch();
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', show);
    form.addEventListener('focusin', show);
    return () => {
      observer.disconnect();
      changes.disconnect();
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', show);
      desk.style.removeProperty('--visible');
      form.removeEventListener('focusin', show);
    };
  }, [root]);
}
