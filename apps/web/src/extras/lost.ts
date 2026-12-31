// Which box lost letters: what the file holds against what was asked, from the receipt and nothing else.
import type { Field, ReceiptView } from '@1994/contract';

export interface Lost { key: string; asked: string; found: string; /** How many letters the file has less. */ missing: number; /** The file holds the beginning, and the rest was cut off. */ cut: boolean }

export function lostLetters(receipt: ReceiptView | undefined, fields: readonly Pick<Field, 'key'>[]): Lost[] {
  return (receipt?.fields ?? []).flatMap(({ key, asked, found }) => {
    // A box that this person may not see is not named here, and one without both values says nothing.
    if (asked === undefined || found === undefined || asked === found || !fields.some((f) => f.key === key)) return [];
    const missing = Math.max(0, [...asked].length - [...found].length);
    return [{ key, asked, found, missing, cut: missing > 0 && asked.startsWith(found) }];
  });
}
