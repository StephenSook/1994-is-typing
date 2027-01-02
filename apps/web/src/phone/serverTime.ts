// What time it is at the shop. How long something of the shop still lasts is never measured with the date of this device: an old computer with an empty
// battery stands in another year. Each answer of the shop can say when it was written, and from there a clock goes on that nobody can set back.
import { steady } from '../app/useClock';

let ahead: number | undefined;
/** `date`: the header of an answer. A browser only shows it when the server allows that. Without it the last one counts, or nobody knows the time. */
export function wroteAt(date: string | null) { const at = Date.parse(date ?? ''); if (at) ahead = at - steady(); }
/** Undefined: no answer has said it yet. Then whoever needs it asks the shop, and the shop says no by itself. */
export const shopTime = () => (ahead === undefined ? undefined : ahead + steady());
