// A question needs a moment to be read. So it takes an answer only from a press that began on this very question after it stood there for that long.
// The second tap of a double tap, or a key that is held down, cannot answer the question that came up under it.

/** How long a question stands before it takes an answer, in milliseconds. */
export const READ_FIRST = 1000;
/** So long after the finger or the key is up its click can still come. Some phones are slow with it. */
const CLICK = 500;

/** `what` is always the question that the button is drawn for. One that was not shown yet is never ripe, so nothing has to run first to be safe. */
export function readFirst(clock = () => performance.now()) {
  let stands: { what: string; since: number } | undefined;
  /** The press that is going on, or was a moment ago. Without `answers` it began too early. */
  let press: { answers?: string; key: boolean; up?: number } | undefined;
  const ripe = (what: string) => stands?.what === what && clock() - stands.since >= READ_FIRST;
  return {
    /** What a person can see now, or nothing. */
    shows(what?: string) { if (stands?.what !== what) stands = what === undefined ? undefined : { what, since: clock() }; },
    ripe,
    /** A finger, a mouse button or a key goes down. */
    begins(what: string, key = false) { press = { key, answers: ripe(what) ? what : undefined }; },
    /** The key is still down. It can have gone down before this button had the keyboard. Then it means something else. */
    repeats() { if (!press?.key || press.up !== undefined) press = { key: true }; },
    /** It is up, or the browser took it away. A click comes at once or never. */
    ends() { if (press) press.up = clock(); },
    /** The keyboard goes somewhere else while a key is down. No click comes from it. */
    leaves() { if (press?.key) press = undefined; },
    /** Does this click answer the question? A screen reader sends only the click. */
    answers(what: string) {
      const began = press?.up !== undefined && clock() - press.up > CLICK ? undefined : press;
      press = undefined;
      return ripe(what) && (!began || began.answers === what);
    },
  };
}
