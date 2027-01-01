// One rule for every sentence that says "missing", "damaged", "changed" or "the same as ours": it may be said only when everything that it rests on
// was read whole. Each such sentence names what that is. If a part of it could not be opened, came too late or stands in a folder that was not listed
// to its end, the sentence becomes "not checked", with the same name in it.
import type { Finding } from '../extras/fit/verdict';
import { UNOPENED } from './shapes';

/** `files`: whose bytes it rests on. `folders`: whose whole list of names it rests on, as in "there is no such file here". */
export interface Ground { files?: readonly { bytes: Uint8Array }[]; folders?: readonly string[] }
export type Sure = (ground: Ground) => boolean;

/** `cut`: the folders that were not listed to their end, in capitals. What stands under one of them is not whole either. */
export const surely = (cut: readonly string[]): Sure => ({ files = [], folders = [] }) =>
  files.every((f) => f.bytes !== UNOPENED) && !folders.some((name) => cut.some((c) => !c || name === c || name.startsWith(`${c}/`)));

/** All sentences of one topic that need a ground. Nothing else may say one of them. */
export function grounded(point: Finding['point'], sure: Sure) {
  const out: Finding[] = [];
  const not = new Set<string>();
  return {
    say<T extends { path: string }>(when: string, all: readonly T[], ground: (one: T) => Ground, values: (sure: T[]) => Finding['values'] = (list) => ({ what: paths(list) })) {
      const known = all.filter((one) => { const yes = sure(ground(one)); if (!yes && one.path) not.add(one.path); return yes; });
      if (known.length) out.push({ point, when, values: values(known) });
    },
    /** What was seen with our own eyes, and rests on nothing else. */
    add: (when: string, values?: Finding['values']) => { out.push({ point, when, values }); },
    all: (): Finding[] => (not.size ? [...out, { point, when: 'unchecked', values: { what: [...not].join(', ') } }] : out),
  };
}
export const paths = (files: readonly { path: string }[]) => files.map((f) => f.path).join(', ');
