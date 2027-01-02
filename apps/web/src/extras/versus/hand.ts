// One old computer with a person at its keyboard. It counts from the first key until the program is at its menu again with the entry saved.
import { Stop } from '../../local/driver';
import type { Files } from '../../local/pc.worker';
import { map } from '../../local/sccv';
import type { ScreenState } from '../../look/crt/state';
import type { Measured } from './run';
import type { Shop } from './shop';
import { isWrong, placeOf, type Place, type Wish } from './steps';

/** What the old keyboard sends for a key without a letter: the letter byte and the number of the key. */
const KEYS: Record<string, readonly [number, number]> = {
  Enter: [13, 28], Backspace: [8, 14], Escape: [27, 1], Tab: [9, 15], ArrowUp: [0, 72], ArrowDown: [0, 80], ArrowLeft: [0, 75], ArrowRight: [0, 77],
  Home: [0, 71], End: [0, 79], PageUp: [0, 73], PageDown: [0, 81], Insert: [0, 82], Delete: [0, 83],
};
const codeOf = (key: string) => KEYS[key] ?? (/^[ -~]$/.test(key) ? [key.charCodeAt(0), 0] as const : undefined);

export interface HandNow { phase: 'starting' | 'on' | 'over' | 'broken'; screen?: ScreenState; place?: Place; begun?: number; counted: Measured }
export interface HandEnd { counted: Measured; files?: Files; typed: Date }
export type Hand = ReturnType<typeof openHand>;

export function openHand(shop: Shop, wish: Wish, clock = () => performance.now()) {
  const counted: Measured = { seconds: 0, until: 0, keys: 0, taps: 0, wrong: 0, stopped: false, helped: false, away: false };
  const all = shop.make();
  const typed = new Date();
  const sent: string[] = [];
  let now: HandNow = { phase: 'starting', counted };
  let saves = false;
  let over: (end: HandEnd) => void = () => undefined;
  const end = new Promise<HandEnd>((done) => { over = done; });
  const heard = new Set<() => void>();
  const set = (change: Partial<HandNow>) => { now = { ...now, ...change, counted: { ...counted } }; for (const run of heard) run(); };
  const seconds = () => (now.begun === undefined ? 0 : (clock() - now.begun) / 1000);

  async function finish(stopped: boolean) {
    if (now.phase === 'over' || now.phase === 'broken') return;
    Object.assign(counted, { stopped, seconds: seconds(), until: seconds() });
    const began = now.phase === 'on';
    set({ phase: 'over' });
    // At its menu the program has closed its files. A computer that was stopped is switched off as it is, as a person would do it.
    const files = began ? await pc.last().catch(() => undefined) : undefined;
    all.end();
    over({ counted: { ...counted }, files, typed });
  }
  const pc = all.make({
    frame({ cells, colours, cursor }) {
      if (now.phase === 'over') return;
      const place = placeOf({ cells, cursor });
      set({ place, screen: { rows: 25, cols: 80, cells, colours, cursor, table: map.text.screen.table, frame: (now.screen?.frame ?? 0) + 1 } });
      if (saves && place.at === 'menu') void finish(false);
    },
    tell: () => undefined,
    pressed(look) {
      const key = sent.shift();
      if (key === undefined || now.phase !== 'on') return;
      if (isWrong(look, key, wish)) counted.wrong++;
      // Only the yes to "is it right?" saves. After it the way back to the menu is the end.
      if (placeOf(look).at === 'right' && key.toUpperCase() === 'S') saves = true;
      set({});
    },
  });
  const ready = pc.start([...shop.program, ...shop.book], typed).then(() => { if (now.phase === 'starting') set({ phase: 'on' }); }, (error: unknown) => {
    all.end();
    if (now.phase !== 'over') set({ phase: 'broken' });
    if (!(error instanceof Stop)) console.warn(error);
  });
  return {
    end, ready,
    get: () => now,
    subscribe: (run: () => void) => { heard.add(run); return () => void heard.delete(run); },
    seconds,
    /** False: the old keyboard has no such key. */
    press(key: string, tapped = false, at = clock()): boolean {
      const code = codeOf(key);
      if (!code || now.phase !== 'on') return !!code;
      counted.keys++;
      if (tapped) counted.taps++;
      sent.push(key);
      set(now.begun === undefined ? { begun: at } : {});
      pc.press?.(...code);
      return true;
    },
    helped() { counted.helped = true; },
    away() { if (now.begun !== undefined) counted.away = true; },
    stop: () => finish(true),
    close() { if (now.phase !== 'over') { now = { ...now, phase: 'over' }; all.end(); } heard.clear(); },
  };
}
