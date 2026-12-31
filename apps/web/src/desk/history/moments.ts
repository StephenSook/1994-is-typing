// The saved copies of the shop, and what lies between two of them. Everything here is read from receipts and from what this
// browser sent itself. Where that is not enough the answer says so.
import type { Form, JobKind, Vals } from '@1994/contract';
import type { Now } from '../../app/now';
import { copiesOf } from '../../look/desktop/copies';
import type { Mine } from '../../session';
import { boxesFor } from './rights';

export interface Moment {
  rev: number;
  jobId: string;
  kind: JobKind;
  device: string;
  /** Sent from this browser. */
  own: boolean;
  rowsBefore?: number;
  rowsAfter?: number;
  /** What the file held in each box that this person may see. */
  values: Vals;
  /** Some words of it are kept from this person. */
  hidden: boolean;
  /** The record that was changed, and what stood in it before. Only known for a change that this browser sent. */
  row?: { key: string; was: Vals };
  /** An undo: the entry that went. A copy that was put back: its number. Only known when this browser asked for it. */
  of?: string;
}

export function momentsOf(now: Pick<Now, 'mine' | 'phone' | 'page'>, form: Pick<Form, 'fields'>): Moment[] {
  const seen = new Set(boxesFor(form).map((f) => f.key));
  const only = (all: Vals): Vals => Object.fromEntries(Object.entries(all).filter(([key]) => seen.has(key)));
  return copiesOf(now).map((r) => {
    const mine: Mine | undefined = now.mine.find((m) => m.id === r.jobId);
    return {
      rev: r.rev, jobId: r.jobId, kind: r.kind, device: r.device, own: !!mine, rowsBefore: r.rowsBefore, rowsAfter: r.rowsAfter,
      hidden: r.hidden, values: only(Object.fromEntries(r.fields.flatMap((f) => (f.found === undefined ? [] : [[f.key, f.found]])))),
      ...(mine?.row && mine.was && { row: { key: mine.row.key, was: only(mine.was) } }), of: mine?.of || undefined,
    };
  });
}

/** One box in both copies. Undefined: the entry is not in that copy. Null: it is, and nobody here knows what stood there. */
export interface BoxPair { key: string; before: string | null | undefined; after: string | null | undefined }
export interface Difference { id: string; what: 'new' | 'gone' | 'changed'; title: string; boxes: BoxPair[]; same: number; hidden: boolean }
export interface Comparison {
  entries: Difference[];
  /** What happened between the two and cannot be read here. With one of these the list above is not the whole truth, so it stays empty. */
  unclear: Moment[];
  /** Numbers of copies that this page never heard of. */
  unknown: number[];
}

/** What a copy holds, told as the way that led to it. */
interface Way { base: number; adds: Map<string, Moment>; edits: Map<string, Moment[]>; unclear: Moment[]; unknown: number[] }

function wayTo(rev: number, byRev: ReadonlyMap<number, Moment>, first: number): Way {
  if (rev < first) return { base: rev, adds: new Map(), edits: new Map(), unclear: [], unknown: [] };
  const event = byRev.get(rev);
  // The copy that was put back is the same as it was then, byte for byte. So its way is the way of that one.
  if (event?.kind === 'restore' && event.of !== undefined && Number(event.of) < rev) return wayTo(Number(event.of), byRev, first);
  const way = wayTo(rev - 1, byRev, first);
  if (!event) return { ...way, unknown: [...way.unknown, rev] };
  if (event.kind === 'add') return { ...way, adds: new Map(way.adds).set(event.jobId, event) };
  if (event.kind === 'undo' && event.of && way.adds.has(event.of)) {
    const adds = new Map(way.adds);
    adds.delete(event.of);
    return { ...way, adds };
  }
  if (event.kind === 'edit') {
    // A change by somebody else does not say which record it was.
    const key = event.row ? `row:${event.row.key}` : `job:${event.jobId}`;
    return { ...way, edits: new Map(way.edits).set(key, [...(way.edits.get(key) ?? []), event]) };
  }
  return { ...way, unclear: [...way.unclear, event] };
}

const titleOf = (values: Vals, form: Pick<Form, 'fields'>) => boxesFor(form).map((f) => values[f.key]).find(Boolean) ?? '';

export function compare(moments: readonly Moment[], older: number, newer: number, form: Pick<Form, 'fields'>): Comparison {
  const [from, to] = [Math.min(older, newer), Math.max(older, newer)];
  const byRev = new Map(moments.map((m) => [m.rev, m]));
  const first = Math.min(...byRev.keys());
  const [a, b] = [wayTo(from, byRev, first), wayTo(to, byRev, first)];
  const order = boxesFor(form).map((f) => f.key);
  const apart = <T,>(x: readonly T[], y: readonly T[]) => [...x.filter((e) => !y.includes(e)), ...y.filter((e) => !x.includes(e))];
  const unclear = [...new Set(apart(a.unclear, b.unclear))];
  // Two ways that begin at different old copies: what lies between those was before this page listened.
  const low = Math.min(a.base, b.base);
  const unknown = [...new Set([...apart(a.unknown, b.unknown), ...Array.from({ length: Math.max(a.base, b.base) - low }, (_, i) => low + i + 1)])].sort((x, y) => x - y);
  if (unclear.length || unknown.length) return { entries: [], unclear, unknown };

  const entries: Difference[] = [];
  const whole = (m: Moment, what: 'new' | 'gone') => entries.push({
    id: m.jobId, what, title: titleOf(m.values, form), same: 0, hidden: m.hidden,
    boxes: order.filter((key) => m.values[key]).map((key) => (what === 'new' ? { key, before: undefined, after: m.values[key]! } : { key, before: m.values[key]!, after: undefined })),
  });
  for (const [id, m] of b.adds) if (!a.adds.has(id)) whole(m, 'new');
  for (const [id, m] of a.adds) if (!b.adds.has(id)) whole(m, 'gone');
  for (const key of new Set([...a.edits.keys(), ...b.edits.keys()])) {
    const [x, y] = [a.edits.get(key) ?? [], b.edits.get(key) ?? []];
    let p = 0;
    while (p < x.length && p < y.length && x[p] === y[p]) p++;
    if (p === x.length && p === y.length) continue;
    // Up to here both are one way. What stood in the record at the fork is written in the next change of either.
    const fork = (x[p] ?? y[p])!.row?.was;
    const [before, after] = [p < x.length ? x.at(-1)!.values : fork, p < y.length ? y.at(-1)!.values : fork];
    const has = order.filter((k) => before?.[k] !== undefined || after?.[k] !== undefined);
    const moved = has.filter((k) => !before || !after || before[k] !== after[k]);
    if (!moved.length) continue;
    entries.push({
      id: key, what: 'changed', title: titleOf(before ?? after ?? {}, form), same: has.length - moved.length, hidden: [...x, ...y].some((m) => m.hidden),
      boxes: moved.map((k) => ({ key: k, before: before?.[k] ?? null, after: after?.[k] ?? null })),
    });
  }
  return { entries, unclear, unknown };
}
