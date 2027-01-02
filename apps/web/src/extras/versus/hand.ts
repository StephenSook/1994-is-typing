// One old computer with a person at its keyboard. The clock starts when the main menu is there, and ends when the program is at it again with the entry saved.
import { Stop } from '../../local/driver';
import type { Files } from '../../local/pc.worker';
import { map } from '../../local/sccv';
import type { ScreenState } from '../../look/crt/state';
import { countIn } from './count';
import type { Measured } from './run';
import type { Shop } from './shop';
import { placeOf, type Place } from './steps';

/** What the old keyboard sends for a key without a letter: the letter byte and the number of the key. */
const KEYS: Record<string, readonly [number, number]> = {
  Enter: [13, 28], Backspace: [8, 14], Escape: [27, 1], Tab: [9, 15], ArrowUp: [0, 72], ArrowDown: [0, 80], ArrowLeft: [0, 75], ArrowRight: [0, 77],
  Home: [0, 71], End: [0, 79], PageUp: [0, 73], PageDown: [0, 81], Insert: [0, 82], Delete: [0, 83], F1: [0, 59],
};
const codeOf = (key: string) => KEYS[key] ?? (/^[ -~]$/.test(key) ? [key.charCodeAt(0), 0] as const : undefined);

export interface HandNow { phase: 'starting' | 'on' | 'over' | 'broken'; screen?: ScreenState; place?: Place; /** The person asked for the next key, and is still at the same place. */ hint: boolean; begun?: number; counted: Measured }
export interface HandEnd { counted: Measured; files?: Files; /** When the old computer was started, and when this side was over. */ typed: Date; ended: Date }
export type Hand = ReturnType<typeof openHand>;

export function openHand(shop: Shop, clock = () => performance.now(), seen = () => document.visibilityState !== 'hidden') {
  const counted: Measured = { seconds: 0, keys: 0, taps: 0, help: 0, stopped: false, helped: false, away: false };
  const all = shop.make();
  const typed = new Date();
  const sent: { key: string; at: number }[] = [];
  let now: HandNow = { phase: 'starting', hint: false, counted };
  /** When the yes that saves was pressed. */
  let saved: number | undefined;
  let over: (end: HandEnd) => void = () => undefined;
  const end = new Promise<HandEnd>((done) => { over = done; });
  let counter: ReturnType<typeof countIn> | undefined;
  const heard = new Set<() => void>();
  const set = (change: Partial<HandNow>) => { now = { ...now, ...change, counted: { ...counted, ...counter?.all } }; for (const run of heard) run(); };
  const since = (at: number) => (now.begun === undefined ? 0 : (at - now.begun) / 1000);
  const seconds = () => since(saved ?? clock());

  /** The clock starts when the menu is there and the page is seen. */
  const begin = () => { if (now.phase === 'on' && now.begun === undefined && seen()) set({ begun: clock() }); };

  async function finish(stopped: boolean) {
    if (now.phase === 'over' || now.phase === 'broken') return;
    Object.assign(counted, { stopped, seconds: seconds(), ...(!stopped && { until: since(clock()) }), ...counter?.all });
    counter?.stop();
    const began = now.phase === 'on';
    set({ phase: 'over' });
    // At its menu the program has closed its files. A computer that was stopped is switched off as it is, as a person would do it.
    const files = began ? await pc.last().catch(() => undefined) : undefined;
    all.end();
    over({ counted: { ...counted }, files, typed, ended: new Date() });
  }
  const pc = all.make({
    frame({ cells, colours, cursor }) {
      if (now.phase === 'over') return;
      const place = placeOf({ cells, cursor });
      // The line is for one step. At the next place it is gone.
      const hint = now.hint && now.place?.at === place.at && now.place.box?.key === place.box?.key;
      set({ place, hint, screen: { rows: 25, cols: 80, cells, colours, cursor, table: map.text.screen.table, frame: (now.screen?.frame ?? 0) + 1 } });
      if (saved !== undefined && place.at === 'menu') void finish(false);
    },
    tell: () => undefined,
    pressed(look) {
      const one = sent.shift();
      if (!one || now.phase !== 'on') return;
      const { key, at } = one;
      // Only the yes to "is it right?" saves. After it the way back to the menu is the end.
      if (placeOf(look).at === 'right' && key.toUpperCase() === 'S') saved = at;
      set({});
    },
  });
  const ready = pc.start([...shop.program, ...shop.book], typed).then(() => { if (now.phase === 'starting') { set({ phase: 'on' }); begin(); } }, (error: unknown) => {
    all.end();
    if (now.phase !== 'over') set({ phase: 'broken' });
    if (!(error instanceof Stop)) console.warn(error);
  });
  return {
    end, ready,
    get: () => now,
    subscribe: (run: () => void) => { heard.add(run); return () => void heard.delete(run); },
    seconds,
    /** Sends one key. False: the old keyboard has no such key. What is pressed is counted by `listen`, with the same rule as in the form. */
    press(key: string, at = clock()): boolean {
      const code = codeOf(key);
      if (!code || now.phase !== 'on') return !!code;
      sent.push({ key, at });
      pc.press?.(...code);
      return true;
    },
    listen(place: HTMLElement) { counter = countIn(place); },
    /** The next key, for this one place. */
    help() { if (now.phase !== 'on' || now.hint) return; counted.help++; set({ hint: true }); },
    /** The page was hidden, or it is seen again. */
    looked() { if (seen()) begin(); else if (now.phase === 'on' && now.begun !== undefined) counted.away = true; },
    stop: () => finish(true),
    close() { counter?.stop(); if (now.phase !== 'over') { now = { ...now, phase: 'over' }; all.end(); } heard.clear(); },
  };
}
