import { unsentOf } from '../src/phone/left';
import type { Mine } from '../src/session';

/** The counts of the entries that no shop said yes to, without those that a shop has and that have no end yet. */
export const notTaken = (all: readonly Mine[]) => unsentOf(all.filter((e) => !e.taken || e.gone));
