// The room behind the page, with the real old screen on its glass and a normal button on every thing.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Name } from '../app/Name';
import { practising } from '../app/now';
import type { OldScreenView } from '../look/crt';
import type { WindowId } from '../look/desktop/windows';
import { RoomBehind, placesFor, type Box, type Places, type Room, type RoomAction, type RoomEvent } from '../look/room';
import type { SoundName } from '../look/sound';
import { brand, type Key } from '../words';
import { useWords } from '../words/use';
import { OldComputer } from './OldComputer';
import { usePurr } from './Purr';
import { Ride } from './Ride';
import { Tapes, type TapesProps } from './Tapes';
import type { DeskState } from './types';
import { useRoomFacts, useRoomMoves } from './useRoomFacts';
import './room-view.css';

export interface RoomViewProps extends Omit<TapesProps, 'place' | 'onLook'> {
  state: DeskState;
  /** The element that holds the room and the form. */
  root?: RefObject<HTMLElement | null>;
  width: number;
  height: number;
  /** False while the visitor sits at the old computer. Then the room waits right in front of the glass. */
  standing: boolean;
  /** Sitting, and the camera has arrived: nothing of the room can be seen. */
  away?: boolean;
  /** On a phone: a picture under the form, with the four buttons below it. */
  under?: boolean;
  onOpen: (id: WindowId) => void;
  onBell: () => void;
  /** The camera has arrived. */
  onThere?: (view: 'desk' | 'screen') => void;
  onView?: (view: OldScreenView | null) => void;
  play: (name: SoundName) => void;
}

const lay = (b: Box): CSSProperties => ({ left: b.x, top: b.y, width: b.width, height: b.height });
/** The dark border of the old screen. It has this width at every size of the letters. */
const BORDER = 20;
const DRAWER_MS = 420;
const THINGS: Partial<Record<RoomAction, Key>> = { cat: 'cat', night: 'lamp', power: 'strip', drawer: 'drawer', receipt: 'printer', papers: 'spike', bell: 'bell', clock: 'clock' };
/** The third ring in a row gets an answer. */
const RINGS = 3;
/** So long a word of the bell or the clock can be read. */
const SAYS_MS = 2600;

export default function RoomView(p: RoomViewProps) {
  const { state, width, height, standing, under, night, onThere, play } = p;
  const said = useWords();
  const t = said.t as (key: Key) => string;
  const [room, setRoom] = useState<Room | null>(null);
  const [view, setView] = useState<OldScreenView | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [pet, purr] = usePurr();
  const [says, setSays] = useState<{ thing: RoomAction; words: string }>();
  useEffect(() => {
    if (!says) return;
    const quiet = setTimeout(() => setSays(undefined), SAYS_MS);
    return () => clearTimeout(quiet);
  }, [says]);
  const facts = useRoomFacts(state, view);
  useRoomMoves(room, state.now);
  const { onView } = p;
  const keepView = useCallback((v: OldScreenView | null) => { setView(v); onView?.(v); }, [onView]);

  // The page came with a still picture of the room under it. It goes when this one is drawn.
  const self = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const first = document.getElementById('room-first');
    const own = self.current?.querySelector('img');
    if (first && own && !under) void own.decode?.().catch(() => undefined).then(() => first.remove());
  }, [under]);

  const hear = (e: RoomEvent) => {
    if (e.type === 'view' && e.done) onThere?.(e.view);
    else if (e.type === 'night') play(e.on ? 'switch-off' : 'switch-on');
    else if (e.type === 'drawer') play(e.open ? 'drawer-open' : 'drawer-close');
    else if (e.type === 'printer-line') play('print');
    else if (e.type === 'cat-purrs') play('purr');
    else if (e.type === 'bell') {
      play('bell');
      if (e.rings === RINGS) setSays({ thing: 'bell', words: t('coming') });
    }
    // A slip that lands has no sound here: the page plays it when the entry joins the line, also where no room is in view.
  };

  const pending = useRef<ReturnType<typeof setTimeout>>(undefined);
  const closeDrawer = useCallback(() => {
    clearTimeout(pending.current);
    pending.current = undefined;
    setDrawer(false);
  }, []);
  // Leaving by the monitor or a shortcut also cancels the drawer.
  useLayoutEffect(() => standing ? closeDrawer : undefined, [standing, closeDrawer]);
  const open = (id: WindowId) => {
    closeDrawer();
    p.onOpen(id);
  };
  const openDrawer = () => {
    if (pending.current !== undefined) return;
    setDrawer(true);
    pending.current = setTimeout(() => open('files'), room?.stats().mode === 'live' ? DRAWER_MS : 0);
  };
  // The one way to the power question. Without it the drawer would open its window behind the question.
  const power = p.onCut && (() => { closeDrawer(); p.onCut?.(); });
  const act: Partial<Record<RoomAction, (() => void) | undefined>> = {
    cat: () => { room?.touchCat(); pet(); }, night: () => p.onNight(!night), power, drawer: openDrawer,
    receipt: () => open('proof'), papers: () => open('line'), bell: () => { room?.ring(); p.onBell(); },
    clock: () => setSays({ thing: 'clock', words: new Date().toLocaleString(said.lang, { weekday: 'long', hour: 'numeric', minute: '2-digit' }) }),
  };

  const rest = placesFor(width, height);
  // Half letters need a fine screen: an old letter is never less than 8 real dots wide. A coarse screen gets the whole ones, made smaller.
  const zoom = rest.program.step >= 2 ? 2 : rest.program.step >= 1.5 ? 1.5 : rest.program.step > 0.75 || devicePixelRatio < 2 ? 1 : 0.5;
  // Made once here, so a move of the camera does not draw the old screen again.
  const glass: ReactNode = p.away ? null : <OldComputer state={state} glass="room" zoom={zoom} tiny={under} onView={keepView} />;

  // A person who marks words on the old screen to copy them does not want to sit down.
  const lean = () => { if (!getSelection()?.toString()) p.onSit(); };
  const over = (at: Places) => {
    const still = at.view === 0;
    return (
      <>
        {under ? <p className="name" style={lay(at.name)} aria-hidden="true"><b dir="ltr">{brand}</b></p> : <Name place={lay(at.name)} practising={practising(state.now)} />}
        {/* On a phone the same old screen stands above the form, so nobody has to hear it twice. */}
        <div className="room-glass" aria-hidden={under || undefined} style={glassAt(at, rest, zoom)} onClick={standing && !under ? lean : undefined}>{glass}</div>
        {p.root && at.twoScreens && <Ride at={at} standing={standing} root={p.root} />}
        {!under && <Tapes {...p} onCut={power} place={{ transform: `translate(${at.tapes.x}px, ${at.tapes.y}px) scale(${Math.max(1, at.tapes.height / 44)})` }} />}
        {still && standing && room?.buttons().map(({ action, box, inView }) => {
          const name = THINGS[action];
          return name && inView && (
            <button
              key={action} type="button" className="thing" data-thing={action} style={lay(box)} disabled={!act[action]} onClick={act[action]}
              aria-pressed={action === 'night' ? !night && !facts.cut : undefined}
            ><span>{t(name)}</span>{action === 'cat' && purr}</button>
          );
        })}
        {/* Always there, so a screen reader hears the words when they come. */}
        <p className="room-says" role="status" style={says && saysAt(room?.buttons().find((b) => b.action === says.thing)?.box, width)}>{says?.words}</p>
      </>
    );
  };

  return (
    <div className="room-place" ref={self} role={under ? undefined : 'region'} aria-label={under ? undefined : t('computer')} inert={!standing} data-away={p.away || undefined}>
      <RoomBehind
        {...facts} width={width} height={height} night={night} view={standing ? 'desk' : 'screen'} drawer={drawer ? 'open' : 'closed'}
        onEvent={hear} onRoom={setRoom} live={under ? 'never' : 'auto'} style={{ background: 'none' }}
      >{over}</RoomBehind>
      {under && <Tapes {...p} onCut={power} onLook={open} />}
    </div>
  );
}

/** Above the thing that speaks, and never over the edge of the window. */
const saysAt = (box: Box | undefined, width: number): CSSProperties | undefined =>
  box && { left: Math.min(Math.max(box.x + box.width / 2, 110), width - 110), top: box.y > 60 ? box.y - 44 : box.y + box.height + 8 };

/** At rest on whole pixels, as the room says. On the way to the glass the old screen grows with it. */
function glassAt(at: Places, rest: Places, zoom: number): CSSProperties {
  const grow = at.view === 0 ? 1 : at.glass.width / rest.glass.width;
  const step = rest.program.step * grow;
  const [x, y] = at.view === 0 ? [at.program.x, at.program.y] : [at.glass.x + at.glass.width / 2 - 320 * step, at.glass.y + at.glass.height / 2 - 200 * step];
  return { transform: `translate(${x - (BORDER * step) / zoom}px, ${y - (BORDER * step) / zoom}px) scale(${step / zoom})`, clipPath: zoom < 1 ? `inset(${BORDER * (1 - zoom)}px round 9px)` : undefined };
}
