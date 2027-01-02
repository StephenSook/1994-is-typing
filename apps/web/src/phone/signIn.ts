import { forgetTyped } from '../app/tabStore';

// The number of one sign-in. The database tells two phones of one person apart by it (docs/plan/DATABASE.md, point 73). It gives no right.
const NAME = '1994:sign-in';
/** The form that the database reads. Anything else there is none. */
const FORM = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/**
 * All tabs of a browser have one sign-in, so the number stands in the storage and nowhere else, and each call reads it there. When this browser keeps
 * nothing there is none: a number of one tab alone would make two sessions of one sign-in, and would outlive a sign-out in the other tab. Then the
 * person can do everything but take the keyboard.
 *
 * `begin` belongs right behind the answer to the person's own sign-in, and `end` to signing out. Not to an event of the library: that comes in every
 * tab, and again when the same sign-in is read once more.
 */
export const signIn = {
  /** False: this browser did not keep it. */
  begin(): boolean {
    // Away with the old one first. That also works where there is no room for a new one.
    signIn.end();
    const number = crypto.randomUUID();
    try { localStorage.setItem(NAME, number); } catch { /* no room, or closed */ }
    return signIn.number() === number;
  },
  /** What the person typed is theirs, so it goes with them. Here, so that no screen can leave it out. */
  end() { forgetTyped(); try { localStorage.removeItem(NAME); } catch { /* closed, so nothing can be read there either */ } },
  number(): string | undefined {
    try {
      const number = localStorage.getItem(NAME) ?? '';
      return FORM.test(number) ? number : undefined;
    } catch { return undefined; }
  },
};
