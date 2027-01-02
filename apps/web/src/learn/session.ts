// One run of the learner on this page: it gets the files, starts the copies and the rules, and keeps what they tell.
import type { ScreenState } from '../look/crt/state';
import { Copies, type Seen } from './copies';
import { given, program } from './given';
import { judge, type Judge } from './judge';
import { loadKit } from './kit';
import { Learner, type Work } from './learner';
import type { At } from './rules';
import { next, start, type Event, type State } from './state';

/** The picture of one copy, and the box its hands are in. It changes many times a second, so it goes past React. */
export interface Picture { screen: ScreenState; at: At | null }
type Kit = Awaited<ReturnType<typeof loadKit>>;

/** How many copies run side by side. Each one keeps one processor core busy, and the page needs one too. */
export const howMany = (cores: number, width: number) => (width < 700 || cores < 5 ? 2 : cores < 8 || width < 1240 ? 4 : 6);

// One copy leaves about 1.1 GB in use in Safari's engine, and a run of several copies took 3.3 to 3.7 GB there (docs/learner.md). That can end
// every page of a phone. So nothing starts when the browser knows a finger and nothing finer, like a mouse, a touchpad or a pen.
const [COARSE, FINE] = [matchMedia('(any-pointer: coarse)'), matchMedia('(any-pointer: fine)')];
const onlyFinger = () => COARSE.matches && !FINE.matches;

export class Session {
  state: State;
  /** The last screen of the copy that changed this box, just before it saved. */
  readonly kept = new Map<string, Picture>();
  /** On which copy a box was changed. */
  readonly lane = new Map<string, number>();
  private pictures: (Picture | undefined)[] = [];
  private frames: number[] = [];
  private work: (Work | undefined)[] = [];
  private readers = new Set<() => void>();
  private lookers = new Map<number, (p: Picture) => void>();
  private kit?: Promise<Kit>;
  private copies?: Copies<Work>;
  private judge?: Judge;
  private run = 0;
  private broke = false;

  constructor(private lanes: number) {
    this.state = start(lanes);
    // A mouse came or went.
    for (const way of [COARSE, FINE]) way.addEventListener('change', () => { if (onlyFinger() !== (this.state.now === 'finger')) this.start(); });
  }

  readonly subscribe = (read: () => void) => { this.readers.add(read); return () => { this.readers.delete(read); }; };
  readonly read = () => this.state;
  private put(e: Event) { this.state = next(this.state, e); for (const read of this.readers) read(); }

  /** Shows a copy's screen to whoever draws it. */
  look(lane: number, show: (p: Picture) => void) {
    this.lookers.set(lane, show);
    const p = this.pictures[lane];
    if (p) show(p);
    return () => { if (this.lookers.get(lane) === show) this.lookers.delete(lane); };
  }
  picture(lane: number) { return this.pictures[lane]; }

  private seen(lane: number, e: Seen) {
    const old = this.pictures[lane];
    if (e.t === 'screen') {
      this.frames[lane] = (this.frames[lane] ?? 0) + 1;
      this.pictures[lane] = { screen: { rows: 25, cols: 80, cells: e.cells, colours: e.colours, cursor: e.cursor, table: given.table, frame: this.frames[lane] }, at: old?.at ?? null };
    } else if (e.note.t === 'box' && old) {
      const { box, value } = this.work[lane] ?? {};
      const known = this.state.boxes.find((b) => b.key === box);
      if (e.note.at === null && box && known && !this.kept.has(box) && value !== known.first) {
        this.kept.set(box, { ...old, at: known.at });
        this.lane.set(box, lane);
      }
      this.pictures[lane] = { ...old, at: e.note.at };
    } else return;
    this.lookers.get(lane)?.(this.pictures[lane]!);
  }

  private plug(kit: Kit) {
    const run = this.run;
    const mine = (e: Event) => { if (run === this.run) this.put(e); };
    return new Copies<Work>(this.lanes, kit, given.table, {
      begin: (lane, work) => { this.work[lane] = work; const p = this.pictures[lane]; if (p) p.at = null; mine({ t: 'begin', lane, work }); },
      seen: (lane, e) => { if (run === this.run) this.seen(lane, e); },
      done: (lane) => { mine({ t: 'done', lane }); },
      lost: (lane) => { mine({ t: 'lost', lane }); },
    });
  }

  private async during(work: () => Promise<unknown>) {
    const run = this.run;
    try { await work(); } catch (error) {
      if (run !== this.run) return;
      this.put({ t: 'broke', why: error instanceof Error ? error.message : String(error) });
      // Nothing of a run that broke is used again: not its rules, and not its files, because they can be the reason.
      this.broke = true;
      this.kit = undefined;
    }
    if (run !== this.run) return;
    this.copies?.end();
    this.copies = undefined;
    this.judge?.end();
    this.judge = undefined;
  }

  /** From the start, on new computers. Every start asks for the pointer again, also the one behind the button and behind a way back. */
  start() {
    this.end();
    if (onlyFinger()) { this.put({ t: 'finger' }); return; }
    const run = ++this.run;
    this.kept.clear();
    this.lane.clear();
    this.pictures = [];
    this.work = [];
    this.put({ t: 'start', lanes: this.lanes });
    void this.during(async () => {
      const kit = await (this.kit ??= loadKit(this.broke));
      if (run !== this.run) return;
      this.broke = false;
      this.copies = this.plug(kit);
      this.copies.hide(document.hidden);
      this.judge = judge(kit.rules, given.table, kit.book);
      await new Learner(this.copies, this.judge, given, program, (e) => { if (run === this.run) this.put(e); }).go();
    });
  }

  private stopped = false;
  pause(on: boolean) { if (this.state.now === 'loading') return; this.stopped = on; this.put({ t: 'pause', on }); this.copies?.hide(on || document.hidden); }
  /** Behind a hidden page nothing runs. */
  hide(on: boolean) { this.copies?.hide(on || this.stopped); }

  end() {
    this.run++;
    this.stopped = false;
    this.copies?.end();
    this.judge?.end();
    this.copies = this.judge = undefined;
  }
}
