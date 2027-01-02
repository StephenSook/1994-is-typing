import type { Field, RecordRow } from '@1994/contract';
import type { Reader } from '../phone/rules';
import { waitAfter } from '../phone/wait';
import { onlyOwn, type Draft } from './entry';
import { steady } from './useClock';

const of = (values: Draft['values'], key: string) => values[key] ?? '';

/**
 * The person sees the record as the shop has it now, with their own words in it. Where somebody else changed the same box too, both values stand there.
 * `name` = the box that names a record: words for one customer do not go into the record of another one that got this number.
 */
export function openAgain(draft: Draft, now: RecordRow, at: number, { fields, reader, name }: { fields: readonly Field[]; reader: Reader; name: string }): Draft {
  const { row: old, bare } = draft;
  const same = now.rowVersion === old!.rowVersion && now.hash === old!.hash;
  const other = !bare && of(old!.values, name) !== of(now.values, name);
  const own = other ? {} : onlyOwn(draft, fields, reader).values;
  const clash = same ? [] : Object.keys(own).filter((k) => of(own, k) !== of(now.values, k) && (bare || of(old!.values, k) !== of(now.values, k)));
  const orders = Object.fromEntries(Object.entries(draft.orders ?? {}).filter(([k]) => Object.hasOwn(own, k)));
  return { ...draft, values: { ...now.values, ...own }, orders, row: now, at, bare: undefined, newer: undefined, gone: undefined, clash: clash.length ? clash : undefined, unsure: [...new Set([...draft.unsure.filter((k) => Object.hasOwn(own, k)), ...clash])] };
}

/** The shop was asked once more about the open record. What the person wrote is never touched here: they look first. */
export function reread(draft: Draft, now: RecordRow | undefined, at: number, how: Parameters<typeof openAgain>[3]): Draft {
  const { row: old, bare } = draft;
  if (!old) return { ...draft, at };
  // `newer` stays, because its version still tells an older answer from the one that brings the record back.
  if (!now || now.key !== old.key) return { ...draft, at, gone: true };
  // A page that asked twice can hear the older answer last. The version goes up also after a delete, so this one says nothing of a record that is back.
  if (now.rowVersion < (draft.newer ?? old).rowVersion) return { ...draft, at };
  if (bare === true || (now.rowVersion === old.rowVersion && now.hash === old.hash)) return openAgain(draft, now, at, how);
  const untouched = !bare && !Object.keys(onlyOwn(draft, how.fields, how.reader).values).length && of(old.values, how.name) === of(now.values, how.name);
  return untouched ? openAgain(draft, now, at, how) : { ...draft, at, gone: undefined, newer: now };
}

/** How often in a row the open record could not be read, and when it may be asked about again. It outlives the form going away under a no of the shop. */
export interface Misses { key?: string; fails: number; until: number }
interface Reading {
  misses: Misses;
  key: string;
  /** So many of them the page shows already. */
  shown: number;
  find: () => Promise<readonly RecordRow[]>;
  came: (row: RecordRow | undefined) => void;
  /** After this the page calls again, and that waits as long as it has to. */
  missed: (fails: number, error?: unknown) => void;
}
/** Asks for the open record. After each miss the next question waits longer, like one about an entry: docs/plan/CONTRACT.md, rule 10. Gives back what ends it. */
export function readOn({ misses, key, shown, find, came, missed }: Reading): () => void {
  if (misses.key !== key) Object.assign(misses, { key, fails: 0, until: 0 });
  if (shown !== misses.fails) { missed(misses.fails); return () => undefined; }
  let over = false;
  const ask = () => void find().then((rows) => {
    misses.fails = misses.until = 0;
    if (!over) came(rows.find((r) => r.key === key));
  }, (error: unknown) => {
    // Also when nobody waits for it any more: a no takes the values away, and with them this question, and the next one comes with the next line.
    misses.until = steady() + waitAfter(misses.fails++);
    missed(misses.fails, error);
  });
  const wait = misses.until - steady();
  if (wait <= 0) { ask(); return () => { over = true; }; }
  const timer = setTimeout(ask, wait);
  return () => { over = true; clearTimeout(timer); };
}
