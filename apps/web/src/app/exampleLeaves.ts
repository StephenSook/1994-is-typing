// The example that went in by itself goes off the phone by itself too, but never under somebody who reads it.
const STAYS = 6000;
const SEEN = ['pointermove', 'wheel'] as const;
const inPhone = (el: EventTarget | null) => !!(el as Element | null)?.closest?.('.ph');

/**
 * Takes the example away 6 seconds after it is over. The time begins only when a hand was seen in this visit: a pointer that moved, a touch or a
 * wheel. The cursor of a screen reader does not reach the page, so without a hand somebody may be listening, and the example stays until "Your turn".
 * A tap, a key, or a focus in the phone means that somebody is at it. Then it stays as well. The page scrolls by itself too, so a scroll alone says nothing.
 */
export function exampleLeaves(hand: boolean, leave: () => void): () => void {
  const over = new AbortController();
  const { signal } = over;
  if (inPhone(document.activeElement)) return () => undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const stay = () => { over.abort(); clearTimeout(timer); };
  const begin = () => { timer ??= setTimeout(() => { stay(); leave(); }, STAYS); };
  for (const what of ['pointerdown', 'keydown'] as const) window.addEventListener(what, stay, { signal });
  window.addEventListener('focusin', (e) => { if (inPhone(e.target)) stay(); }, { signal });
  for (const what of SEEN) window.addEventListener(what, begin, { signal, passive: true });
  if (hand) begin();
  return stay;
}
