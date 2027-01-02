// What time it is at the shop. How long something of the shop still lasts is never measured with the date of this device: an old computer with an empty
// battery stands in another year. Each answer of the shop can say when it was written, and from there a clock goes on that nobody can set back.

let [gone, last, day] = [0, 0, 0];
/**
 * A time that only goes forward, also when somebody sets the clock. A browser can stop its own one while the computer sleeps, and the time of day goes on
 * then. So the larger step of the two counts.
 */
export function steady(): number {
  const [r, d] = [performance.now(), Date.now()];
  if (!day) [gone, last, day] = [r, r, d];
  gone += Math.max(0, r - last, d - day);
  [last, day] = [r, d];
  return gone;
}

let ahead: number | undefined;
/** `date`: the header of an answer. A browser only shows it when the server allows that. Without it the last one counts, or nobody knows the time. */
export function wroteAt(date: string | null) { const at = Date.parse(date ?? ''); if (at) ahead = at - steady(); }
/** Undefined: no answer has said it yet. Then whoever needs it asks the shop, and the shop says no by itself. */
export const shopTime = () => (ahead === undefined ? undefined : ahead + steady());
