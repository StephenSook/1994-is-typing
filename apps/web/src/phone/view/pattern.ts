import type { PhoneModel } from '../../app/usePhone';

/** How the old program wrote a box, when it put marks of its own into it. From the receipt, or else not at all. */
export function patternOf({ job, entry }: PhoneModel, key: string): string | undefined {
  const shown = job?.receipt?.fields.find((f) => f.key === key)?.shown?.trim();
  return shown && /[^\p{L}\p{N} ]/u.test(shown) && shown !== entry?.values[key]?.toUpperCase() ? shown : undefined;
}
