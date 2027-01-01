// A question needs a moment to be read. So it takes an answer only from a press that began on this very question after it stood there for that long.
// The second tap of a double tap, or a key that is held down, cannot answer the question that came up under it.

/** How long a question stands before it takes an answer, in milliseconds. */
export const READ_FIRST = 1000;
/** So long after a key or a finger is up a screen reader's click can still be the click of that press. */
const CLICK = 500;
/** One finger, one mouse or the keyboard. */
type By = number | 'key';

/** `what` is always the question that the button is drawn for. One that was not shown yet is never ripe, so nothing has to run first to be safe. */
export function readFirst(clock = () => performance.now()) {
  let stands: { what: string; since: number } | undefined;
  /** The presses that go on, or that ended and whose click did not come yet. Without `answers` one began too early. */
  const presses = new Map<By, { answers?: string; up?: number }>();
  const ripe = (what: string, at = clock()) => stands?.what === what && at - stands.since >= READ_FIRST;
  return {
    /** What a person can see now, or nothing. */
    shows(what?: string) { if (stands?.what !== what) stands = what === undefined ? undefined : { what, since: clock() }; },
    ripe,
    /** A finger, a mouse button or a key goes down. `at`: when that really was. A busy page hears of it later. */
    begins(what: string, at = clock(), by: By = 0) {
      // The click of a press that is over comes before the next press, or never.
      for (const [other, { up }] of presses) if (up !== undefined) presses.delete(other);
      presses.set(by, { answers: ripe(what, Math.min(at, clock())) ? what : undefined });
    },
    /** The key is still down. It can have gone down before this button had the keyboard. Then it means something else. */
    repeats() { if (presses.get('key')?.up !== undefined || !presses.has('key')) presses.set('key', {}); },
    /** It is up. Its click comes now. */
    ends(by: By = 0) { const press = presses.get(by); if (press) press.up = clock(); },
    /** The browser took it away, or the keyboard goes somewhere else while a key is down. No click comes from it. */
    leaves(by: By) { presses.delete(by); },
    /** Does this click answer the question? `hand`: it comes from a finger or a mouse. A screen reader and a key send a click without one.
     *  After an answer the second begins again, so the same answer is not given twice in one breath. */
    answers(what: string, hand = false) {
      // A click belongs to the press that ended last. When none did, it is the newest one: a key is still down, or nobody saw the end.
      const [by, press] = [...presses].reverse().sort(([, a], [, b]) => (b.up ?? 0) - (a.up ?? 0))[0] ?? [];
      if (by !== undefined) presses.delete(by);
      const late = !hand && press?.up !== undefined && clock() - press.up > CLICK;
      const yes = ripe(what) && (!press || late || press.answers === what);
      if (yes) stands = { what, since: clock() };
      return yes;
    },
  };
}
