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
  /** What the shop calls the record. Only known when this page heard it on the live line, or changed it. */
  key?: string;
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
      ...(mine?.row && mine.was && { row: { key: mine.row.key, was: only(mine.was) } }),
      key: now.page?.rows?.get(r.rev) ?? (mine?.row && `${mine.formId} ${mine.row.key}`), of: mine?.of || undefined,
    };
  });
}

/** One box in both copies. Undefined: the entry is not in that copy. Null: it is, and nobody here knows what stood there. */
export interface BoxPair { key: string; before: string | null | undefined; after: string | null | undefined }
/** `boxes` can be empty: then the entry was changed, and nothing of it is in a box that this person may see. */
export interface Difference { id: string; what: 'new' | 'gone' | 'changed'; title: string; boxes: BoxPair[]; same: number; hidden: boolean }
export interface Comparison {
  entries: Difference[];
  /** What happened between the two and cannot be read here. With one of these the list above is not the whole truth, so it stays empty. */
  unclear: Moment[];
  /** Numbers of copies that this page never heard of. */
  unknown: number[];
}

/** One change of the shop. Only a number: this page never heard what happened there. */
type Step = Moment | number;
/** What a copy holds, told as the changes that led to it. */
interface Way { base: number; steps: Step[] }

function wayTo(rev: number, byRev: ReadonlyMap<number, Moment>, first: number): Way {
  if (rev < first) return { base: rev, steps: [] };
  const event = byRev.get(rev);
  // The copy that was put back is the same as it was then, byte for byte. So its way is the way of that one.
  if (event?.kind === 'restore' && event.of !== undefined && Number(event.of) < rev) return wayTo(Number(event.of), byRev, first);
  const way = wayTo(rev - 1, byRev, first);
  return { ...way, steps: [...way.steps, event ?? rev] };
}

/** One record of the shop, as far as the steps tell of it. */
interface Rec {
  id: string;
  /** What the shop calls it. Without this, any change of an unknown record could be about this one. */
  key?: string;
  /** Undefined: nobody here knows all of it. */
  values?: Vals;
  hidden: boolean;
  /** Its changes since the two copies parted, and what stood in it right before them. */
  edits: Moment[];
  start?: Vals;
  /** Steps that perhaps changed this record too. */
  doubts: Step[];
  /** Added entries that perhaps are this same record. */
  maybe: string[];
}
type Shop = Map<string, Rec>;

/** The shop after these steps. What is not known for sure is written down as a doubt. `fog` collects the steps that nobody here can read. */
function walk(from: Shop, steps: readonly Step[], fog?: Set<Step>): Shop {
  const shop: Shop = new Map([...from].map(([id, r]) => [id, { ...r, edits: [], start: r.doubts.length ? undefined : r.values, doubts: [...r.doubts] }]));
  for (const step of steps) {
    if (typeof step !== 'number' && step.kind === 'add') {
      shop.set(step.jobId, { id: step.jobId, key: step.key, values: step.values, hidden: step.hidden, edits: [], doubts: [], maybe: [] });
    } else if (typeof step !== 'number' && step.kind === 'undo' && step.of && shop.has(step.of)) {
      shop.delete(step.of);
    } else if (typeof step !== 'number' && step.kind === 'edit') {
      change(shop, step);
    } else {
      fog?.add(step);
      for (const r of shop.values()) r.doubts.push(step);
    }
  }
  return shop;
}

function change(shop: Shop, step: Moment) {
  const { key, row } = step;
  let rec = key === undefined ? undefined : [...shop.values()].findLast((r) => r.key === key);
  if (!rec) {
    const others = [...shop.values()].filter((r) => key === undefined || r.key === undefined);
    for (const r of others) r.doubts.push(step);
    rec = { id: key === undefined ? `job:${step.jobId}` : `row:${key}`, key, hidden: false, edits: [], doubts: [], maybe: others.map((r) => r.id) };
    shop.set(rec.id, rec);
  }
  // The shop takes a change only when the record is still what the person had opened. So that is what stood in it.
  if (row) { rec.values = row.was; rec.doubts = []; }
  // Something in between perhaps changed it. What this change does not name is not known then, and the old words do not come back.
  else if (rec.doubts.length) rec.values = undefined;
  if (!rec.edits.length) rec.start = rec.doubts.length ? undefined : rec.values;
  rec.edits.push(step);
  rec.values = rec.values && { ...rec.values, ...step.values };
  rec.hidden ||= step.hidden;
}

const titleOf = (values: Vals, form: Pick<Form, 'fields'>) => boxesFor(form).map((f) => values[f.key]).find(Boolean) ?? '';

export function compare(moments: readonly Moment[], older: number, newer: number, form: Pick<Form, 'fields'>): Comparison {
  const byRev = new Map(moments.map((m) => [m.rev, m]));
  const first = Math.min(...byRev.keys());
  const [from, to] = [wayTo(Math.min(older, newer), byRev, first), wayTo(Math.max(older, newer), byRev, first)];
  const fog = new Set<Step>();
  // Two ways that begin at different old copies: what lies between those was before this page listened.
  const low = Math.min(from.base, to.base);
  for (let rev = low + 1; rev <= Math.max(from.base, to.base); rev++) fog.add(rev);

  let n = 0;
  while (n < from.steps.length && n < to.steps.length && from.steps[n] === to.steps[n]) n++;
  const fork = walk(new Map(), from.steps.slice(0, n));
  const [a, b] = [walk(fork, from.steps.slice(n), fog), walk(fork, to.steps.slice(n), fog)];

  const order = boxesFor(form).map((f) => f.key);
  const entries: Difference[] = [];
  const changed: { key?: string; edits: Moment[] }[] = [];
  for (const id of new Set([...a.keys(), ...b.keys()])) {
    const [x, y] = [a.get(id), b.get(id)];
    const edits = [...(x?.edits ?? []), ...(y?.edits ?? [])];
    const one = (x ?? y)!;
    // An added entry has the number of its job. Any other record was in the shop before.
    if (byAdd(id, byRev)) {
      if (x && y && !edits.length) continue;
      if (edits.length) changed.push({ key: one.key, edits });
      if (!x || !y) {
        for (const step of one.doubts) fog.add(step);
        const [what, values] = [x ? 'gone' as const : 'new' as const, one.values ?? {}];
        entries.push({
          id, what, title: titleOf(values, form), same: 0, hidden: one.hidden,
          boxes: order.filter((key) => values[key]).map((key) => (what === 'new' ? { key, before: undefined, after: values[key]! } : { key, before: values[key]!, after: undefined })),
        });
        continue;
      }
    } else {
      if (!edits.length) continue;
      changed.push({ key: one.key, edits });
      // It could be an entry that only one of the two copies has.
      if ([...(x?.maybe ?? []), ...(y?.maybe ?? [])].some((other) => !a.has(other) || !b.has(other))) for (const step of edits) fog.add(step);
    }
    const start = (x?.edits.length ? x : y?.edits.length ? y : undefined)?.start;
    const at = (r: Rec | undefined) => (r?.edits.length ? r.values ?? Object.assign({}, ...r.edits.map((m) => m.values)) as Vals : start);
    const [before, after] = [at(x), at(y)];
    const has = order.filter((k) => before?.[k] !== undefined || after?.[k] !== undefined);
    const known = has.filter((k) => before?.[k] !== undefined && after?.[k] !== undefined);
    // After several changes the record can be what it was before. Without one box that is known to differ nobody here can tell.
    if (edits.length > 1 && (!before || !after || known.length < has.length) && !known.some((k) => before![k] !== after![k])) for (const step of edits) fog.add(step);
    const moved = has.filter((k) => !before || !after || before[k] !== after[k]);
    const hidden = edits.some((m) => m.hidden);
    // Something that this person may not see can be different, so this is not the same as no difference.
    if (!moved.length && !hidden) continue;
    entries.push({
      id, what: 'changed', title: titleOf(before ?? after ?? {}, form), same: has.length - moved.length, hidden,
      boxes: moved.map((k) => ({ key: k, before: before?.[k] ?? null, after: after?.[k] ?? null })),
    });
  }
  // Two changes that perhaps are of one record cannot stand as two.
  changed.forEach((one, i) => changed.slice(i + 1).forEach((other) => { if (one.key === undefined || other.key === undefined) for (const step of [...one.edits, ...other.edits]) fog.add(step); }));

  const unclear = [...fog].filter((step) => typeof step !== 'number').sort((p, q) => p.rev - q.rev);
  const unknown = [...fog].filter((step) => typeof step === 'number').sort((p, q) => p - q);
  return { entries: fog.size ? [] : entries, unclear, unknown };
}
const byAdd = (id: string, byRev: ReadonlyMap<number, Moment>) => [...byRev.values()].some((m) => m.kind === 'add' && m.jobId === id);
