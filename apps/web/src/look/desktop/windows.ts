import { useCallback, useMemo, useReducer, useRef } from 'react';
import type { Key } from '../../words';
import { fitCell } from '../crt/fit';
import type { PictureName } from './pixels';

export const WINDOWS = {
  program: { title: 'windowProgram', icon: 'program', width: 660 },
  line: { title: 'windowLine', icon: 'line', width: 324 },
  files: { title: 'windowFiles', icon: 'files', width: 324 },
  learn: { title: 'windowLearn', icon: 'learn', width: 600 },
  proof: { title: 'windowProof', icon: 'proof', width: 660 },
  wont: { title: 'windowLimits', icon: 'wont', width: 400 },
  trash: { title: 'windowTrash', icon: 'trash', width: 380 },
} as const satisfies Record<string, { title: Key; icon: PictureName; width: number }>;

export type WindowId = keyof typeof WINDOWS;
export const WINDOW_IDS = Object.keys(WINDOWS) as WindowId[];

/** The glass is 80 by 25 letters of 8 by 16, and the frame and the lines around it need this much more. */
const AROUND = { width: 20, height: 110 };
/** How large the old program can be on this desk with the short windows beside it and a piece of the proof under it. */
export const programZoom = (width: number, height: number): 1 | 1.5 | 2 =>
  ([2, 1.5] as const).find((z) => width >= 640 * z + AROUND.width + 372 && height >= 400 * z + AROUND.height + 52 + 238) ?? 1;
/** A letter takes whole dots of the display. When the page is made smaller to 90%, the glass is therefore wider than its 640. */
const glass = (zoom: number) => { const cell = fitCell(typeof devicePixelRatio === 'number' ? devicePixelRatio || 1 : 1, zoom); return { width: Math.ceil(80 * cell.cssWidth), height: Math.ceil(25 * cell.cssHeight) }; };
const widthOf = (id: WindowId, zoom: number) => (id === 'program' || id === 'proof' ? glass(zoom).width + AROUND.width : WINDOWS[id].width);

export interface Spot { x: number; y: number }
type Spots = Record<WindowId, Spot>;
/** Where the icons stand: below the windows, at the top of the free left side, or one under the other at the edge. */
type Icons = 'low' | 'high' | 'edge';
/** The column of the icons at the edge: its width, and the height that all seven need. */
const EDGE = { width: 128, height: 830 };

/** The first places of the windows: nothing covers the old program, and the program is next to the phone. */
export function tidy(width: number, height: number): { spots: Spots; open: WindowId[]; icons: Icons } {
  const zoom = programZoom(width, height);
  const programX = Math.max(6, width - widthOf('program', zoom) - 14);
  const wide = width >= 1010;
  const tall = height >= 760;
  // On a very wide desk the icons have the left side for themselves, and all windows stand together near the phone.
  const besideX = programX - WINDOWS.line.width - 24;
  const roomy = besideX >= 350;
  const x = roomy ? besideX : 16;
  const below = glass(zoom).height + AROUND.height + 52;
  // Wide, but too low for larger letters: the whole proof stands beside the old program, and the short windows under it.
  const proofX = programX - widthOf('proof', zoom) - 24;
  const edge = zoom === 1 && proofX >= EDGE.width && height >= EDGE.height;
  // On a low desk the shop files move up, off the icons.
  const filesY = roomy ? 218 : height < 800 ? 172 : 196;
  const spots: Spots = {
    program: { x: programX, y: 42 },
    line: wide ? { x, y: roomy ? 42 : 20 } : { x: 14, y: height - 190 },
    files: wide ? { x, y: filesY } : { x: Math.max(14, width - 340), y: height - 212 },
    proof: { x: programX, y: tall && wide ? below : 200 },
    learn: { x: Math.max(6, programX - 60), y: 120 },
    wont: { x: Math.max(6, programX - 40), y: 150 },
    trash: { x: Math.max(6, programX + 40), y: 210 },
    ...(edge && { proof: { x: proofX, y: 42 }, files: { x: programX, y: below }, line: { x: programX + WINDOWS.program.width - WINDOWS.line.width, y: below } }),
  };
  return { spots, icons: edge ? 'edge' : roomy ? 'high' : 'low', open: wide ? (tall ? ['files', 'line', 'proof', 'program'] : ['files', 'line', 'program']) : ['program'] };
}

interface State { moved: Partial<Spots>; /** Open windows, the front one last. */ stack: WindowId[]; /** The window a person just asked for. It takes the keyboard. */ asked?: { id: WindowId } }
type Act = { do: 'open' | 'close' | 'front'; id: WindowId } | { do: 'move'; id: WindowId; to: Spot } | { do: 'tidy'; stack: WindowId[] };

export function reduce(state: State, act: Act): State {
  switch (act.do) {
    case 'open': return { ...state, stack: [...state.stack.filter((id) => id !== act.id), act.id], asked: { id: act.id } };
    case 'front':
      if (state.stack.at(-1) === act.id || !state.stack.includes(act.id)) return state;
      return { ...state, stack: [...state.stack.filter((id) => id !== act.id), act.id] };
    case 'close': return { ...state, stack: state.stack.filter((id) => id !== act.id) };
    case 'move': return { ...state, moved: { ...state.moved, [act.id]: act.to } };
    case 'tidy': return { moved: {}, stack: act.stack };
  }
}

/** Keeps the title bar of a window where a hand can reach it. */
export const keepIn = (spot: Spot, own: number, width: number, height: number): Spot => ({
  x: Math.round(Math.min(Math.max(spot.x, 60 - own), width - 60)),
  y: Math.round(Math.min(Math.max(spot.y, 0), height - 40)),
});

/** For a page that reads from right to left the whole desk is turned around: the icons and the phone change sides too. */
export const turned = (spots: Spots, width: number, zoom = 1): Spots =>
  Object.fromEntries(WINDOW_IDS.map((id) => [id, { x: width - widthOf(id, zoom) - spots[id].x, y: spots[id].y }])) as Spots;

export function useWindows(width: number, height: number, rtl = false) {
  const zoom = programZoom(width, height);
  const first = useMemo(() => { const { spots, ...more } = tidy(width, height); return { ...more, spots: rtl ? turned(spots, width, zoom) : spots }; }, [width, height, zoom, rtl]);
  const [state, act] = useReducer(reduce, { moved: {}, stack: first.open });
  const openers = useRef(new Map<WindowId, HTMLElement>());
  const spotOf = (id: WindowId) => keepIn(state.moved[id] ?? first.spots[id], widthOf(id, zoom), width, height);
  return {
    width,
    height,
    zoom,
    icons: first.icons,
    widthOf: (id: WindowId) => widthOf(id, zoom),
    stack: state.stack,
    asked: state.asked,
    front: state.stack.at(-1),
    spotOf,
    open: useCallback((id: WindowId) => {
      const from = document.activeElement;
      if (from instanceof HTMLElement && from !== document.body) openers.current.set(id, from);
      else openers.current.delete(id);
      act({ do: 'open', id });
    }, []),
    /** What had the keyboard when a person opened this window. */
    openerOf: useCallback((id: WindowId) => openers.current.get(id), []),
    close: useCallback((id: WindowId) => act({ do: 'close', id }), []),
    toFront: useCallback((id: WindowId) => act({ do: 'front', id }), []),
    move: useCallback((id: WindowId, to: Spot) => act({ do: 'move', id, to }), []),
    tidyUp: () => act({ do: 'tidy', stack: first.open }),
  };
}
