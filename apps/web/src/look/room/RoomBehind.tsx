// The room for a React page. It draws itself behind whatever the page puts inside, and hands over
// every place in page pixels, again whenever one of them changes.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { placesFor, type Places } from './camera.ts';
import { Room, type RoomOptions } from './room.ts';
import { AT_REST, type RoomListener, type RoomState } from './state.ts';
import { roomHtml } from './still.ts';

export interface RoomBehindProps extends Partial<RoomState> {
  width: number;
  height: number;
  /** The last typed letter. A new `at` is a new press, even of the same letter. */
  typed?: { letter: string; at: number };
  /** Changes with each real read of the disk. */
  read?: number | string;
  onEvent?: RoomListener;
  /** Folder of the pictures and room.glb. */
  base?: string;
  live?: RoomOptions['live'];
  evenIfSlow?: boolean;
  /** Gives the room itself, for touchCat(), ring() and buttons(). Null when it is gone. Keep this function the same between renders. */
  onRoom?: (room: Room | null) => void;
  className?: string;
  style?: CSSProperties;
  children?: (places: Places) => ReactNode;
}

const FIELDS = ['power', 'cut', 'night', 'light', 'papers', 'view', 'drawer', 'printed', 'disks', 'program'] as const;

export function RoomBehind(p: RoomBehindProps) {
  const { width, height, typed, read, base, live, evenIfSlow, onRoom } = p;
  const root = useRef<HTMLDivElement>(null);
  const room = useRef<Room | null>(null);
  const events = useRef(p.onEvent);
  const [view, setView] = useState(p.view === 'screen' ? 1 : 0);
  const places = useMemo(() => placesFor(width, height, view), [width, height, view]);
  const said = JSON.stringify(FIELDS.map((k) => p[k] ?? null));
  const state = useMemo(() => {
    const values = JSON.parse(said) as unknown[];
    return Object.fromEntries(FIELDS.flatMap((k, i) => (values[i] === null && k !== 'program' ? [] : [[k, values[i]]]))) as Partial<RoomState>;
  }, [said]);
  const first = useRef(state);
  // in the page from the first paint, and never touched by React again
  const [picture] = useState(() => ({ __html: roomHtml(base, p.night || p.cut ? 'night' : 'day') }));

  useEffect(() => { events.current = p.onEvent; });
  useLayoutEffect(() => {
    const made = new Room({ root: root.current!, state: first.current, base, live, evenIfSlow, onEvent: (e) => events.current?.(e), onPlaces: (at) => setView(at.view) });
    room.current = made;
    onRoom?.(made);
    return () => { onRoom?.(null); made.destroy(); room.current = null; };
  }, [base, live, evenIfSlow, onRoom]);
  useEffect(() => { room.current?.resize(width, height); }, [width, height]);
  useEffect(() => { first.current = state; room.current?.set({ ...AT_REST, ...state }); }, [state]);
  const lastTyped = useRef(typed?.at);
  useEffect(() => {
    if (!typed || typed.at === lastTyped.current) return;
    lastTyped.current = typed.at;
    room.current?.press(typed.letter);
  }, [typed]);
  const lastRead = useRef(read);
  useEffect(() => {
    if (read === lastRead.current) return;
    lastRead.current = read;
    room.current?.read();
  }, [read]);

  return (
    <div className={p.className ? `backroom ${p.className}` : 'backroom'} style={{ width, height, ...p.style }} ref={root}>
      <div className="backroom-still-first" dangerouslySetInnerHTML={picture} />
      <div className="backroom-over">{p.children?.(places)}</div>
    </div>
  );
}
