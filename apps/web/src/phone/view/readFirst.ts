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
  /** The presses that go on, or that ended and whose click did not come yet, in the order in which they began. Without `answers` one began too early.
   *  `up`: when this page heard of its end. `upAt`: when that really was. */
  let presses: { by: By; answers?: string; up?: number; upAt?: number }[] = [];
  /** Not the ones of the same finger or key that still go on: nobody saw their end, and it went down again. */
  const others = (by: By) => presses.filter((p) => p.by !== by || p.up !== undefined);
  const goesOn = (by: By) => presses.find((p) => p.by === by && p.up === undefined);
  const ripe = (what: string, at = clock()) => stands?.what === what && at - stands.since >= READ_FIRST;
  return {
    /** What a person can see now, or nothing. */
    shows(what?: string) { if (stands?.what !== what) stands = what === undefined ? undefined : { what, since: clock() }; },
    ripe,
    /** A finger, a mouse button or a key goes down. `at`: when that really was. A busy page hears of it later. */
    begins(what: string, at = clock(), by: By = 0) {
      // After a busy time a browser can send down, up, down, up and only then the two clicks. So a press that is over is forgotten only when its
      // click cannot come any more: both by the clock of this page and by the time of the events.
      presses = others(by).filter((p) => p.up === undefined || Math.min(clock() - p.up, at - p.upAt!) <= CLICK);
      presses.push({ by, answers: ripe(what, Math.min(at, clock())) ? what : undefined });
    },
    /** The key is still down. It can have gone down before this button had the keyboard. Then it means something else. */
    repeats() { if (!goesOn('key')) presses = [...presses.filter((p) => p.by !== 'key'), { by: 'key' }]; },
    /** It is up. Its click comes now. */
    ends(by: By = 0, at = clock()) { const press = goesOn(by); if (press) { press.up = clock(); press.upAt = at; } },
    /** The browser took it away, or the keyboard goes somewhere else while a key is down. No click comes from it. */
    leaves(by: By) { presses = others(by); },
    /** Does this click answer the question? `hand`: it comes from a finger or a mouse. A screen reader and a key send a click without one.
     *  After an answer the second begins again, so the same answer is not given twice in one breath. */
    answers(what: string, hand = false) {
      // The clicks come in the order in which the presses ended. When none did, it is the newest one: a key is still down, or nobody saw the end.
      const press = presses.filter((p) => p.up !== undefined).sort((a, b) => a.up! - b.up!)[0] ?? presses.at(-1);
      presses = presses.filter((p) => p !== press);
      const late = !hand && press?.up !== undefined && clock() - press.up > CLICK;
      const yes = ripe(what) && (!press || late || press.answers === what);
      if (yes) stands = { what, since: clock() };
      return yes;
    },
  };
}
