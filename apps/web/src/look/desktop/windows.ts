import { useCallback, useMemo, useReducer } from 'react';
import type { Key } from '../../words';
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

export interface Spot { x: number; y: number }
type Spots = Record<WindowId, Spot>;

/** The first places of the windows: nothing covers the old program, and the program is next to the phone. */
export function tidy(width: number, height: number): { spots: Spots; open: WindowId[] } {
  const programX = Math.max(6, width - WINDOWS.program.width - 14);
  const wide = width >= 1010;
  const tall = height >= 760;
  const spots: Spots = {
    program: { x: programX, y: 42 },
    line: wide ? { x: 16, y: 20 } : { x: 14, y: height - 190 },
    files: wide ? { x: 16, y: 196 } : { x: Math.max(14, width - 340), y: height - 212 },
    proof: { x: programX, y: tall && wide ? 562 : 200 },
    learn: { x: Math.max(6, programX - 60), y: 120 },
    wont: { x: Math.max(6, programX - 40), y: 150 },
    trash: { x: Math.max(6, programX + 40), y: 210 },
  };
  return { spots, open: wide ? (tall ? ['files', 'line', 'proof', 'program'] : ['files', 'line', 'program']) : ['program'] };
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
export const turned = (spots: Spots, width: number): Spots =>
  Object.fromEntries(WINDOW_IDS.map((id) => [id, { x: width - WINDOWS[id].width - spots[id].x, y: spots[id].y }])) as Spots;

export function useWindows(width: number, height: number, rtl = false) {
  const first = useMemo(() => { const { spots, open } = tidy(width, height); return { open, spots: rtl ? turned(spots, width) : spots }; }, [width, height, rtl]);
  const [state, act] = useReducer(reduce, { moved: {}, stack: first.open });
  const spotOf = (id: WindowId) => keepIn(state.moved[id] ?? first.spots[id], WINDOWS[id].width, width, height);
  return {
    height,
    stack: state.stack,
    asked: state.asked,
    front: state.stack.at(-1),
    spotOf,
    open: useCallback((id: WindowId) => act({ do: 'open', id }), []),
    close: useCallback((id: WindowId) => act({ do: 'close', id }), []),
    toFront: useCallback((id: WindowId) => act({ do: 'front', id }), []),
    move: useCallback((id: WindowId, to: Spot) => act({ do: 'move', id, to }), []),
    tidyUp: () => act({ do: 'tidy', stack: first.open }),
  };
}
