// May the values of the shop stand on the page? This is the one place that says it: docs/plan/CONTRACT.md, rules 13 to 15. The values are everything that
// the shop said about a record: records, previews, receipts, the entries of others, the old screen, and what it put into a box that nobody touched.
import { CLOCK_EVERY, HIDE_AFTER } from '../phone/clocks';

/** When a question went out, and how many times somebody had said no before it. */
export interface Asked { at: number; after: number }
interface Options { steady: () => number; later: (ms: number, run: () => Promise<void>) => () => void; /** All of them go now. */ hide: () => void }

export function sight({ steady, later, hide }: Options) {
  let last = -Infinity;
  let refused = 0;
  let dark = false;
  let cancel: (() => void) | undefined;
  /** Also for a page that somebody looks at again: its timers can have slept. */
  function look() {
    cancel?.();
    cancel = undefined;
    const left = last + HIDE_AFTER - steady();
    if (left > 0) cancel = later(Math.min(left, CLOCK_EVERY), async () => look());
    else if (last > -Infinity) { last = -Infinity; hide(); }
  }
  const asks = (): Asked => ({ at: steady(), after: refused });
  const forget = () => { refused++; last = -Infinity; cancel?.(); cancel = undefined; };
  return {
    asks, look,
    /** For how long nobody confirmed the right. */
    age: () => (dark ? Infinity : steady() - last),
    /** Somebody said no, and nobody has said yes since. Then the shop is asked at once. */
    get dark() { return dark; },
    /** The shop answered, or said something on a line that is open for this person. False: that says nothing about now. */
    confirm({ at, after }: Asked = asks()): boolean {
      if (after !== refused || at + HIDE_AFTER <= steady()) return false;
      last = Math.max(last, at);
      dark = false;
      look();
      return true;
    },
    /** A 403, or other rights. Only a question from after this one counts. */
    refuse() { forget(); dark = true; hide(); },
    /** Was anything refused since this question went out? */
    since: ({ after }: Asked) => after !== refused,
    forget,
  };
}

/** What the contract has a meaning for. Any other 4xx to a question is a no. */
const MEANS = new Set([401, 404, 408, 409, 410, 422, 426, 429]);
export const isNo = (status: number) => status >= 400 && status < 500 && !MEANS.has(status);
