// The saved copies of the shop, and what lies between two of them. Everything here is read from the store as it is now.
// Where that is not enough the answer says so.
import type { Form, JobKind, Vals } from '@1994/contract';
import type { Now } from '../../app/now';
import { copiesOf } from '../../look/desktop/copies';
import type { Named } from './asked';
import { boxesFor } from './rights';

export interface Moment {
  rev: number;
  jobId: string;
  kind: JobKind;
  device: string;
  /** What the file held in each box that this person may see. */
  values: Vals;
  /** Some words of it are kept from this person. */
  hidden: boolean;
  /** What the shop calls the record that came, changed or went. */
  key?: string;
  /** All that stood in the record before the change. Only known for a change that this browser sent. */
  was?: Vals;
  /** The number of the copy that was put back. Only known when this browser asked for it. */
  of?: number;
}

export function momentsOf(now: Pick<Now, 'mine' | 'phone' | 'page'>, form: Pick<Form, 'fields'>): Moment[] {
  const seen = new Set(boxesFor(form).map((f) => f.key));
  const only = (all: Vals): Vals => Object.fromEntries(Object.entries(all).filter(([key]) => seen.has(key)));
  return copiesOf(now).map((r: Named) => {
    const mine = now.mine.find((m) => m.id === r.jobId);
    return {
      rev: r.rev, jobId: r.jobId, kind: r.kind, device: r.device, hidden: r.hidden,
      values: only(Object.fromEntries(r.fields.flatMap((f) => (f.found === undefined ? [] : [[f.key, f.found]])))),
      key: r.changedRowKey ?? r.goneRowKey,
      ...(mine?.row && mine.was && { was: only(mine.was) }),
      ...(r.kind === 'restore' && mine?.of && { of: Number(mine.of) }),
    };
  });
}

export interface BoxPair { key: string; before: string; after: string }
/** unsure = it was changed, and not all of it is known or may be seen. So nobody here can say how the two differ, or if they do. */
export interface Difference { id: string; what: 'new' | 'gone' | 'changed' | 'unsure'; title: string; boxes: BoxPair[]; same: number; hidden: boolean }
export interface Comparison {
  entries: Difference[];
  /** What happened between the two and cannot be read here. With one of these the list above is not the whole truth, so it stays empty. */
  unclear: Moment[];
  /** Copies that this page never heard of, from and to. */
  unknown: [from: number, to: number][];
}
type Step = Moment | [from: number, to: number];

/** The changes that led to a copy, the newest first. A copy that was put back is the same as it was then, so its way goes on from there. */
function wayTo(rev: number, moments: readonly Moment[]): Step[] {
  const way: Step[] = [];
  for (let at = rev; at > 0;) {
    // The newest first, so this is the nearest one that the page knows.
    const next = moments.find((m) => m.rev <= at);
    if (next?.rev !== at) { way.push([(next?.rev ?? 0) + 1, at]); at = next?.rev ?? 0; continue; }
    if (next.kind === 'restore' && next.of !== undefined && next.of < at) { at = next.of; continue; }
    way.push(next);
    at--;
  }
  return way;
}
const readable = (step: Step): step is Moment & { key: string } => !Array.isArray(step) && step.key !== undefined && ['add', 'edit', 'undo'].includes(step.kind);

/** One record. Without `values` nobody here knows what stands in it. */
interface Rec { id: string; values?: Vals; hidden: boolean }
/** What the shop calls a record, and the record. Null: it is not in the shop. Missing: nothing is known of it. */
type Book = Map<string, Rec | null>;

/** The book after these steps. */
function replay(from: Book, steps: readonly Step[]): Book {
  const book = new Map(from);
  for (const step of steps) {
    // Whatever happened there can have changed any record.
    if (!readable(step)) { book.clear(); continue; }
    const { key, kind, rev, hidden, values, was } = step;
    const before = book.get(key);
    // The shop takes a change only when the record is still what the person had opened. So that is what stood in it.
    if (before && was) before.values = was;
    if (kind === 'undo') book.set(key, null);
    else if (kind === 'add') book.set(key, { id: `add ${rev}`, values, hidden });
    // A change that is hidden in part can have touched any box that it does not name.
    else { const all = hidden ? {} : was ?? before?.values; book.set(key, { id: before?.id ?? `row ${key}`, values: all && { ...all, ...values }, hidden: hidden || !!before?.hidden }); }
  }
  return book;
}

/** A record that one side never touched, as the first step of the other side found it. */
function found(key: string, steps: readonly Step[]): Rec | null {
  const first = steps.find((step) => readable(step) && step.key === key) as Moment;
  return first.kind === 'add' ? null : { id: `row ${key}`, values: first.was, hidden: false };
}

export function compare(moments: readonly Moment[], one: number, other: number, form: Pick<Form, 'fields'>): Comparison {
  const [from, to] = [wayTo(Math.min(one, other), moments).reverse(), wayTo(Math.max(one, other), moments).reverse()];
  const both: Step[] = [];
  while (from.length && to.length) {
    const [a, b] = [from[0]!, to[0]!];
    if (Array.isArray(a) && Array.isArray(b) && a[0] === b[0]) {
      const end = Math.min(a[1], b[1]);
      both.push([a[0], end]);
      for (const [way, [, last]] of [[from, a], [to, b]] as const) { way.shift(); if (last > end) way.unshift([end + 1, last]); }
    } else if (a === b) { both.push(a); from.shift(); to.shift(); } else break;
  }
  const between = [...from, ...to];
  const unknown = between.filter((step): step is [number, number] => Array.isArray(step)).sort((p, q) => p[0] - q[0]);
  const unclear = between.filter((step): step is Moment => !Array.isArray(step) && !readable(step)).sort((p, q) => p.rev - q.rev);
  if (unknown.length || unclear.length) return { entries: [], unclear, unknown };

  const start = replay(new Map(), both);
  const [before, after] = [replay(start, from), replay(start, to)];
  const boxes = boxesFor(form).map((f) => f.key);
  const titleOf = (...all: (Rec | null)[]) => all.flatMap((r) => boxes.map((k) => r?.values?.[k])).find(Boolean) ?? '';
  const whole = (what: 'new' | 'gone', r: Rec): Difference => ({
    id: `${what} ${r.id}`, what, title: titleOf(r), same: 0, hidden: r.hidden,
    boxes: boxes.flatMap((key) => { const text = r.values?.[key]; return text ? [{ key, before: what === 'gone' ? text : '', after: what === 'new' ? text : '' }] : []; }),
  });
  const entries = [...new Set(between.flatMap((step) => (readable(step) ? [step.key] : [])))].flatMap((key): Difference[] => {
    const x = before.has(key) ? before.get(key)! : found(key, to);
    const y = after.has(key) ? after.get(key)! : found(key, from);
    if (x === y) return [];
    // A key can be used again. Then it is another record.
    if (!x || !y || x.id !== y.id) return [...(x ? [whole('gone', x)] : []), ...(y ? [whole('new', y)] : [])];
    const [a, b] = [x.values ?? {}, y.values ?? {}];
    const has = boxes.filter((k) => a[k] !== undefined || b[k] !== undefined);
    const known = x.values && y.values && !x.hidden && !y.hidden && has.every((k) => a[k] !== undefined && b[k] !== undefined);
    if (!known) return [{ id: x.id, what: 'unsure', title: titleOf(y, x), boxes: [], same: 0, hidden: x.hidden || y.hidden }];
    const moved = has.filter((k) => a[k] !== b[k]);
    return moved.length ? [{ id: x.id, what: 'changed', title: titleOf(x, y), same: has.length - moved.length, hidden: false, boxes: moved.map((k) => ({ key: k, before: a[k]!, after: b[k]! })) }] : [];
  });
  return { entries, unclear, unknown };
}
