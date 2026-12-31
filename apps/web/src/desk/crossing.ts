// The word crosses from the phone into the old program, letter by letter.

/** A letter without its accent and its case, so that "ã" on the phone meets "A" in 1994. */
export const plain = (letter: string) => letter.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();

const counts = (letter: string) => /[\p{L}\p{N}]/u.test(letter);

/**
 * The part of the phone's word that the old program does not have yet.
 * Marks that the old box prints by itself, such as "(" or "-", are not letters of the person's word.
 */
export function stillToCome(mine: string, typed: string): string {
  const letters = [...mine];
  let at = 0;
  for (const old of typed) {
    if (counts(old)) {
      const found = letters.findIndex((l, i) => i >= at && counts(l) && plain(l) === plain(old));
      if (found >= 0) at = found + 1;
    } else if (letters[at] !== undefined && !counts(letters[at]!)) at++;
  }
  return letters.slice(at).join('');
}
