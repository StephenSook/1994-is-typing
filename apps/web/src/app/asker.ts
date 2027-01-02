// When the shop is asked about an entry: docs/plan/CONTRACT.md, rules 9, 10 and 13. Every question goes out here, so there is one for each entry at a time, three in all.
import type { JobAnswer } from '@1994/contract';
import { askOpenEntriesEvery, askTheRightAfter } from '@1994/contract/clocks.json';
import { sure, type Page } from '../phone/page';
import { waitAfter } from '../phone/wait';
import { LetGo } from './now';

const MOST = 3;
/** After so many questions in a row without an answer the entry says so. */
const SILENT = 3;
const RIGHT_AFTER = askTheRightAfter * 1000;
const OPEN_EVERY = askOpenEntriesEvery * 1000;
const OPEN: ReadonlySet<string> = new Set(['waiting', 'typing', 'checking']);

/** What came back. good: it came in time, and nothing happened to the entry since the question went out. Else it is late. job null: the shop has no such number. */
export interface Said { job: JobAnswer | null; good: boolean }
interface Wish { yes: (job: JobAnswer | null) => void; no: (error: unknown) => void }
interface Note { must?: boolean; /** A person asked, and that ends the wait too. */ forced?: boolean; fails: number; /** So many late answers in a row. */ lates: number; until: number; asked: number; going?: boolean; wishes: Wish[] }

interface Options {
  steady: () => number;
  later: (ms: number, run: () => Promise<void>) => () => void;
  page: () => Page | null;
  /** The entries that somebody sees now, the first one first. */
  drawn: () => readonly string[];
  /** Is somebody there, and a network? Else nobody asks, and every wait stands still. */
  awake: () => boolean;
  /** It is on its way to the shop, which cannot say yet if it has it. */
  onItsWay: (id: string) => boolean;
  /** This phone wrote down that the shop has it. When no word of it is known, only an answer can tell what became of it. `must`: something happened, and then that is so for one that the shop forgot too. */
  taken: (id: string, must: boolean) => boolean;
  ask: (id: string) => Promise<Said>;
  /** For how long nobody confirmed the right to see the values of the shop. Nothing: that is not for a question to find out now. */
  rightAge: () => number | undefined;
  onSilent: (ids: ReadonlySet<string>) => void;
}

export function asker(o: Options) {
  const notes = new Map<string, Note>();
  /** Since when nobody asks, and how long that was before. */
  let asleep: number | undefined;
  let slept = 0;
  /** The time of every wait here. It stands still while nobody asks, so a wait that begins then is no longer after it either. */
  const time = () => (asleep ?? o.steady()) - slept;
  let cancel: (() => void) | undefined;
  let soon = false;
  let over = false;
  let silent = '';
  const noteOf = (id: string) => {
    let note = notes.get(id);
    if (!note) notes.set(id, (note = { fails: 0, lates: 0, until: 0, asked: time(), wishes: [] }));
    return note;
  };

  /** Does this entry need a question? `left`: in so many milliseconds it will. */
  function needs(id: string, note: Note, page: Page): { now: boolean; left?: number } {
    if (note.forced || note.wishes.length || page.asks.has(id)) return { now: true };
    const [state, on, known] = [page.jobs.get(id)?.state, page.proofs.get(id), page.book.get(id)];
    if (!known) return { now: o.taken(id, !!note.must) };
    if (known.torn || on === 'unfit' || state === 'unsure') return { now: false };
    if (note.must) return { now: true };
    if (state === 'saved' || state === 'undone') return { now: typeof on !== 'object' || (!on.plain && sure(page)) };
    if (page.live || !known.state || !OPEN.has(known.state)) return { now: false };
    const left = note.asked + OPEN_EVERY - time();
    return { now: left <= 0, left };
  }

  function go(id: string, note: Note) {
    Object.assign(note, { going: true, asked: time() });
    const ends = (run: () => void) => { note.going = false; run(); pump(); };
    o.ask(id).then(({ job, good }) => ends(() => {
      note.must = !good;
      if (good) Object.assign(note, { forced: false, fails: 0, lates: 0, until: 0, asked: time() });
      // The first late one says that something happened, so the shop is asked again at once. A shop that stays behind would bring the same again and again.
      else if (++note.lates > 1) note.until = time() + waitAfter(note.lates - 2);
      // What came late proves nothing. Whoever wants to know waits for the next answer.
      if (good) for (const { yes } of note.wishes.splice(0)) yes(job);
    }), (error: unknown) => ends(() => {
      if (!(error instanceof LetGo)) Object.assign(note, { must: true, until: time() + waitAfter(note.fails++) });
      for (const { no } of note.wishes.splice(0)) no(error);
    }));
  }

  function look() {
    cancel?.();
    cancel = undefined;
    const page = o.page();
    if (over || !page) return;
    if (!o.awake()) { asleep ??= o.steady(); return; }
    if (asleep !== undefined) { slept += o.steady() - asleep; asleep = undefined; }
    const now = time();

    const drawn = o.drawn();
    const running = () => [...notes.values()].filter((n) => n.going).length;
    const waits: number[] = [];
    /** Can it be asked about now? Else the time when it can be is noted. */
    const free = (id: string, note: Note) => {
      if (note.going || o.onItsWay(id)) return false;
      if (note.until > now) waits.push(note.until - now);
      return note.until <= now;
    };
    // What somebody waits for goes also when nobody sees it: the line cannot go on before it.
    for (const id of new Set([...drawn, ...[...notes].flatMap(([id, note]) => (note.wishes.length ? [id] : []))])) {
      const note = noteOf(id);
      const need = needs(id, note, page);
      if (!need.now) { if (need.left !== undefined) waits.push(need.left); } else if (free(id, note) && running() < MOST) go(id, note);
    }
    const age = o.rightAge();
    if (age !== undefined && !running()) {
      const who = drawn.find((id) => page.book.has(id) && free(id, noteOf(id)));
      if (age < RIGHT_AFTER) waits.push(RIGHT_AFTER - age); else if (who) go(who, noteOf(who));
    }
    const quiet = new Set([...notes].filter(([, n]) => n.fails >= SILENT).map(([id]) => id));
    if ([...quiet].join() !== silent) { silent = [...quiet].join(); o.onSilent(quiet); }
    if (waits.length) cancel = o.later(Math.min(...waits), async () => look());
  }
  /** Many things happen in one moment, so the page looks once after all of them. */
  function pump() { if (!soon) { soon = true; queueMicrotask(() => { soon = false; look(); }); } }

  return {
    pump,
    /** Something was said that is no proof, so the shop is asked about it. */
    must(id: string) { noteOf(id).must = true; pump(); },
    /** A person tapped, so it does not wait any longer. */
    soon(id: string) { noteOf(id).until = 0; },
    /** The next answer about this entry. Null: the shop does not have it. `person`: somebody tapped, so it does not wait. */
    want(id: string, person = false): Promise<JobAnswer | null> {
      const note = noteOf(id);
      if (person) Object.assign(note, { forced: true, until: 0 });
      return new Promise((yes, no) => { if (over) { no(new LetGo()); return; } note.wishes.push({ yes, no }); pump(); });
    },
    /** The page let go of the shop. */
    drop() { const all = [...notes.values()]; notes.clear(); silent = ''; for (const { wishes } of all) for (const { no } of wishes) no(new LetGo()); },
    close() { over = true; cancel?.(); this.drop(); },
  };
}
