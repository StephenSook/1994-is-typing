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
  useVisibleField(root, layout);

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

// Decide from the contents, not the height of the already constrained form.
// The strip includes the old keyboard. The visual viewport excludes the phone keyboard.
function useVisibleField(root: RefObject<HTMLElement | null>, layout: Layout) {
  const shown = useRef<string | undefined>(undefined);
  useEffect(() => {
    const desk = root.current;
    const form = desk?.querySelector<HTMLElement>('.ph');
    if (!desk || !form || typeof ResizeObserver === 'undefined') return;
    const viewport = window.visualViewport;
    const phone = layout === 'phone';
    const bar = desk.querySelector<HTMLElement>('.bar');
    const strip = desk.querySelector<HTMLElement>('.strip');
    const show = () => {
      const top = viewport?.offsetTop ?? 0;
      const height = viewport?.height ?? innerHeight;
      if (phone && height < innerHeight && viewport?.scale === 1) desk.style.setProperty('--visible', height + 'px');
      else desk.style.removeProperty('--visible');
      const footer = form.querySelector<HTMLElement>('.ph-foot');
      const row = form.querySelector<HTMLElement>('.row');
      const space = phone ? height - (bar?.offsetHeight ?? 0) - (strip?.offsetHeight ?? 0) : form.clientHeight;
      const fits = !!row && !!footer && space >= row.offsetHeight + footer.offsetHeight;
      const returning = phone && fits && !desk.classList.contains('form-fits');
      desk.classList.toggle('form-fits', fits);
      const page = phone && !fits;
      const field = form.querySelector<HTMLElement>(':is(input, select, textarea, button, a):focus');
      const answer = footer?.querySelector<HTMLElement>('.answer:is([data-key=saved],[data-key=refused],[data-key=unsure])');
      // A result is an event, not a scroll target for every viewport change.
      const key = answer?.dataset.key;
      const reveal = key && key !== shown.current;
      shown.current = key;
      const target = field ?? (reveal && answer?.querySelector('.answer-title'));
      if (!target || (!field && desk.querySelector('.old-keys :focus'))) return;
      // Drop the outer offset before reading the new inner scroll bounds.
      if (phone && scrollY && (field ? returning : !page || footer?.matches(':first-child'))) window.scrollTo(0, 0);
      const box = form.getBoundingClientRect();
      if (!box.height) return;
      const scale = form.offsetHeight / box.height;
      const sticky = footer && !footer.contains(target) && getComputedStyle(footer).position === 'sticky';
      const start = page ? top : Math.max(top, box.top);
      const end = Math.min(page ? Infinity : box.bottom, top + height, sticky ? footer.getBoundingClientRect().top : Infinity);
      // The text range can extend beyond its line box at large text sizes.
      const words = document.createRange();
      if (!field) words.selectNodeContents(target);
      const rect = field ? field.getBoundingClientRect() : words.getBoundingClientRect();
      const mark = !field && answer?.querySelector('.answer-say svg')?.getBoundingClientRect();
      const receipt = !field && answer?.querySelector('.checks-open')?.getBoundingClientRect();
      const first = Math.min(rect.top, mark ? mark.top : Infinity);
      const last = Math.max(rect.bottom, mark ? mark.bottom : 0, receipt ? receipt.bottom : 0);
      if (first >= start && last <= end) return;
      // If the target itself cannot fit, align once at its leading edge.
      const move = first < start || last - first >= end - start
        ? Math.floor((first - start) * scale)
        : Math.ceil((last - end) * scale);
      if (page) window.scrollBy(0, move);
      else form.scrollTop += move;
    };
    const observer = new ResizeObserver(show);
    const watch = () => {
      observer.disconnect();
      for (const el of [bar, strip, form, ...form.children, form.querySelector('.row'), form.querySelector('.answer-title')])
        if (el) observer.observe(el);
    };
    const changes = new MutationObserver(watch);
    changes.observe(form, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-key'] });
    watch();
    show();
    viewport?.addEventListener('resize', show);
    viewport?.addEventListener('scroll', show);
    form.addEventListener('focusin', show);
    return () => {
      observer.disconnect();
      changes.disconnect();
      viewport?.removeEventListener('resize', show);
      viewport?.removeEventListener('scroll', show);
      form.removeEventListener('focusin', show);
      desk.classList.remove('form-fits');
      desk.style.removeProperty('--visible');
    };
  }, [root, layout]);
}
