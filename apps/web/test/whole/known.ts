// What one page may say, worked out a second time from what reached it. It follows docs/plan/CONTRACT.md, "Only an answer to read_job proves", and uses
// no code of the page. It counts only what disturbs an entry for sure, so a page that asks once more than it has to is not wrong here.
import type { JobInSnapshot, JobState } from '@1994/contract';

/** What this browser wrote down, whichever of its tabs did it: for each entry its version and the times of the questions whose answers proved it. */
export interface Marks { at: Map<string, { version: number; times: Set<number> }>; ops: Map<string, number>; /** How often the shop did not have this number. */ gone: Map<string, number> }
export const marks = (): Marks => ({ at: new Map(), ops: new Map(), gone: new Map() });

export class Known {
  private all = 0;
  private readonly one = new Map<string, number>();
  /** For one story at a time. */
  private trace(...what: unknown[]) { if (process.env.WHOLE_TRACE) process.stdout.write(`    ${what.map((w) => (typeof w === 'string' ? w.slice(0, 12) : JSON.stringify(w))).join(' ')}\n`); }
  readonly version = new Map<string, number>();
  private readonly state = new Map<string, JobState>();
  /** The version of which two things were said. */
  readonly torn = new Map<string, number>();
  /** The last answer that proved something, or the opposite of it. */
  private readonly good = new Map<string, { state: JobState; version: number; holds: boolean; stamp: string; /** Or it came after something that took its right away. */ either?: true }>();
  /** What came since the page was quiet, and the moment at which it came: the shop of the page, and how often somebody said no. */
  private fresh: { id: string; mark?: { version: number; times: Set<number> }; stamp: string; was: string }[] = [];
  /** How many of those this page knows. */
  private readonly read = new Map<string, number>();
  constructor(private readonly kept: Marks) {}

  /** What this phone wrote down before this page began. */
  begins(id: string, version: number, state?: JobState) { this.trace('begins', id, version, state); this.read.set(id, this.kept.gone.get(id) ?? 0); this.version.set(id, version); if (state) this.state.set(id, state); else this.torn.set(id, version); }
  /**
   * This page takes over the work, and reads what the one before wrote down. When the shop did not have the number meanwhile, all that was heard of it is over,
   * in every page of this browser: rule 18. So what is written down counts, and not what this page heard before. Else the newer of the two counts.
   */
  takes(id: string, { version, state }: { version: number; state?: JobState }) {
    const has = this.version.get(id) ?? 0;
    const over = (this.kept.gone.get(id) ?? 0) > (this.read.get(id) ?? 0);
    if (over) this.forgets(id);
    if (over || version > has || (version === has && !state)) this.begins(id, version, state);
  }
  private forgets(id: string) { for (const all of [this.version, this.state, this.torn, this.good]) all.delete(id); this.read.set(id, this.kept.gone.get(id) ?? 0); }
  /** What happened to this entry so far. The same text before and after a question means that nothing came between. */
  stamp(id: string) { return `${this.all} ${this.one.get(id) ?? 0}`; }
  /** Rule 4: it can be about every entry. `lost`: also the time of a proof counts no longer. */
  every(lost: boolean) { this.trace('every', lost); this.all++; if (lost) this.kept.at.clear(); }
  /** Rule 3: it is about this one. */
  stir(id: string) { this.trace('stir', id); this.one.set(id, (this.one.get(id) ?? 0) + 1); this.kept.at.delete(id); }

  /** Any word about an entry, whoever said it and however late. */
  word({ id, kind, state, stateVersion, receipt }: JobInSnapshot) {
    const known = this.version.get(id) ?? 0;
    this.trace('word', id, kind, state, stateVersion);
    if (stateVersion > known) { this.version.set(id, stateVersion); this.state.set(id, state); this.stir(id); }
    else if (stateVersion === known && this.state.get(id) !== state) { this.torn.set(id, stateVersion); this.stir(id); }
    if (kind !== 'undo' || state !== 'saved' || stateVersion <= (this.kept.ops.get(id) ?? 0)) return;
    this.kept.ops.set(id, stateVersion);
    if (receipt?.targetJobId) this.stir(receipt.targetJobId); else this.every(true);
  }
  /** An answer to read_job in time, with nothing in between. */
  proves({ id, state, stateVersion }: JobInSnapshot, holds: boolean, asked: number, moment: string) {
    this.trace('proves', id, state, stateVersion, holds, asked);
    this.good.set(id, { state, version: stateVersion, holds, stamp: this.stamp(id) });
    this.fresh.push({ id, stamp: this.stamp(id), was: moment });
    if (!holds || this.isTorn(id)) return void this.kept.at.delete(id);
    const mark = this.kept.at.get(id);
    if (mark?.version === stateVersion) mark.times.add(asked); else this.kept.at.set(id, { version: stateVersion, times: new Set([asked]) });
  }
  /** The shop does not have it. */
  gone(id: string, moment: string) {
    this.trace('gone', id);
    const mark = this.kept.at.get(id);
    this.kept.gone.set(id, (this.kept.gone.get(id) ?? 0) + 1);
    this.kept.at.delete(id);
    this.forgets(id);
    this.one.set(id, (this.one.get(id) ?? 0) + 1);
    if (mark) this.fresh.push({ id, mark, stamp: this.stamp(id), was: moment });
  }

  /**
   * Nothing moves any more. When two things came at the same moment, nobody can say from here which of the two the page heard first. So an entry that the shop
   * did not find may stand there with the time of its proof, and one that was proven may stand there without it. `no`: somebody said no meanwhile. A page that
   * heard that no after its question went out counts the answer for nothing, also when the shop had said no before.
   */
  settle(moment: string, no: boolean) {
    const all = this.fresh.splice(0);
    const sure = ({ id, stamp, was }: (typeof all)[number]) => !no && stamp === this.stamp(id) && was === moment;
    for (const [n, one] of all.entries()) {
      if (sure(one)) continue;
      const { id, mark } = one;
      const good = this.good.get(id);
      if (!mark) { if (good) good.either = true; continue; }
      // It was asked about once more after that, and the answer proved it for sure. Then only the time of that question counts.
      if (all.slice(n + 1).some((next) => next.id === id && !next.mark && sure(next))) continue;
      const since = this.kept.at.get(id);
      this.kept.at.set(id, since ? { version: since.version, times: new Set([...since.times, ...(since.version === mark.version ? mark.times : [])]) } : mark);
    }
  }

  isTorn(id: string) { return (this.torn.get(id) ?? 0) >= (this.version.get(id) ?? 1); }
  /** What the last answer said, when it still counts. */
  now(id: string) {
    const good = this.good.get(id);
    return good && good.stamp === this.stamp(id) && good.version === this.version.get(id) && !this.isTorn(id) ? good : undefined;
  }
}
