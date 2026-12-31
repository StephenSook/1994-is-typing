/** The same letters and length as the phone apps and the database use. */
const TOKEN = /^[\w-]{20,200}$/;

/**
 * Takes the invitation out of the address at once, so that it stays in no address bar, no history and no picture of the screen.
 * The part after # never reaches a server by itself. From here on it is only in the memory of this page.
 */
export function takeInvitation(place: Pick<Location, 'hash' | 'pathname'> = location, past: Pick<History, 'replaceState'> = history): string | null {
  const token = place.hash.slice(1);
  if (token) past.replaceState(null, '', place.pathname);
  return TOKEN.test(token) ? token : null;
}

/** Codes of a call that is missing or not allowed. That is a fault of ours, and says nothing about the invitation. */
const OURS = /^(PGRST|42)/;

/**
 * Wrong, used and ended all get one answer, so nobody can find out which it was.
 * Everything else can still work with a second try.
 */
export function isGone(error: unknown): boolean {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  return [400, 403, 404, 410].includes(status ?? 0) && !OURS.test(code ?? '');
}
