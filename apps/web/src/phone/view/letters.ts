const TWINS: Record<string, string> = { '\u0142': 'l', '\u0141': 'L', '\u00f8': 'o', '\u00d8': 'O', '\u0111': 'd', '\u0110': 'D', '\u00df': 'ss', '\u00e6': 'ae', '\u00c6': 'AE', '\u0153': 'oe', '\u0152': 'OE', '\u0131': 'i', '\u2019': "'", '\u2018': "'", '\u2013': '-', '\u2014': '-' };

/** A plain letter to offer in place of one that the old program does not have. The person still chooses. */
export function twinOf(letter: string): string | undefined {
  if (TWINS[letter]) return TWINS[letter];
  const plain = letter.normalize('NFD').replace(/\p{M}/gu, '');
  return plain !== letter && /^[\x20-\x7e]+$/.test(plain) ? plain : undefined;
}

export function replaceAt(value: string, at: number, by: string): string {
  const letters = [...value];
  letters.splice(at, 1, by);
  return letters.join('');
}
