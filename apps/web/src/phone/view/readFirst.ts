// A question needs a moment to be read. So it takes an answer only from a press that began after it stood there for that long.
// The second tap of a double tap, or a key that is held down, cannot answer the question that came up under it.

/** How long a question stands before it takes an answer, in milliseconds. */
export const READ_FIRST = 1000;

export function readFirst(clock = () => performance.now()) {
  let stands: { what: string; since: number } | undefined;
  /** What the press that is going on now can answer. null: it began too early. Nothing: nobody presses. */
  let press: string | null | undefined;
  const ripe = () => (stands && clock() - stands.since >= READ_FIRST ? stands.what : null);
  return {
    /** What a person can see now, or nothing. */
    shows(what?: string) { if (stands?.what !== what) stands = what === undefined ? undefined : { what, since: clock() }; },
    ripe: () => ripe() !== null,
    /** A finger, a mouse button or a key goes down. `held`: the key is only down since before. */
    begins(held = false) { press = held ? null : ripe(); },
    /** The press is over. Does it answer what stands there now? A screen reader sends only this. */
    answers() {
      const began = press === undefined ? ripe() : press;
      press = undefined;
      return began !== null && began === stands?.what;
    },
  };
}
