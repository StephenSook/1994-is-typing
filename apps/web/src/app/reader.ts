// How this person writes dates and numbers, and small helps for the boxes of any learned form.
import type { Field, Form } from '@1994/contract';
import type { Reader } from '../phone/rules';

export type Order = NonNullable<Reader['order']>;

/** Day, month and year in the order of the person's own country. "en" alone does not tell, so the browser's full tag is used when it fits. */
export function readerFor(lang: string, tag = navigator.language): Required<Pick<Reader, 'order' | 'locale'>> {
  const locale = tag.split('-')[0] === lang.split('-')[0] ? tag : lang;
  const parts = new Intl.DateTimeFormat(locale, { calendar: 'gregory', numberingSystem: 'latn' }).formatToParts(0);
  const order = parts.filter((p) => ['day', 'month', 'year'].includes(p.type)).map((p) => p.type[0]).join('');
  return { locale, order: order === 'mdy' || order === 'ymd' ? order : 'dmy' };
}

/** A number pad has no slash. So the page puts it in while the person types, and never when they take letters away. */
export function dateTyped(before: string, now: string, order: Order): string {
  if (now.length < before.length || /[^\d/]/.test(now)) return now;
  const digits = now.replace(/\D/g, '');
  const sizes = [...order].map((k) => (k === 'y' ? 4 : 2));
  if (now.includes('/') && now.split('/').some((part, i) => i < 2 && part.length < sizes[i]!)) return now;
  let at = 0;
  // What is too much stays at the end, where the person sees it and the check of the date says no.
  const parts = sizes.map((size, i) => digits.slice(at, i < 2 ? (at += size) : undefined)).filter(Boolean);
  const full = parts.length < 3 && parts.at(-1)?.length === sizes[parts.length - 1];
  return parts.join('/') + (full ? '/' : '');
}

const isDigit = (code: number) => /\p{Nd}/u.test(String.fromCodePoint(code));
/**
 * Digits of any script as 0 to 9. A Persian or an Arabic keyboard has its own, and the old program does not know them.
 * Every script has its ten in a row. Some stand right behind another ten, so the row is walked to its start and counted in tens.
 */
export const latinDigits = (text: string): string => text.replace(/\p{Nd}/gu, (digit) => {
  const code = digit.codePointAt(0)!;
  let first = code;
  while (first && isDigit(first - 1)) first--;
  return String((code - first) % 10);
});

/** Which keys the phone shows for a box. A pattern of digits opens the number pad. */
export function keysFor({ kind, box }: Field): 'text' | 'numeric' | 'tel' | 'decimal' {
  if (kind === 'number') return box.number?.places ? 'decimal' : 'numeric';
  if (kind === 'date') return 'numeric';
  if (!box.mask || /[AX]/.test(box.mask)) return 'text';
  return box.mask.startsWith('(') ? 'tel' : 'numeric';
}

const YES: Record<string, readonly [yes: string, no: string]> = { pt: ['S', 'N'], es: ['S', 'N'], it: ['S', 'N'], en: ['Y', 'N'], fr: ['O', 'N'], de: ['J', 'N'], nl: ['J', 'N'], pl: ['T', 'N'], cs: ['A', 'N'] };
/** 'yes' or 'no' when the two choices of a box are those words in the old program's language. */
export function yesOrNo(choice: string, field: Field, form: Pick<Form, 'oldLanguage'>): 'yes' | 'no' | undefined {
  const pair = YES[form.oldLanguage.split('-')[0]!];
  const { choices } = field.box;
  if (!pair || choices?.length !== 2 || !pair.every((p) => choices.some((c) => c.toUpperCase()[0] === p))) return undefined;
  return choice.toUpperCase()[0] === pair[0] ? 'yes' : 'no';
}

/** The boxes that are seen first: four, and every box that must be filled in. The others wait behind "More". */
export function firstBoxes(fields: readonly Field[]): readonly Field[] {
  const must = fields.filter((f) => f.box.required).length;
  let free = Math.max(0, 4 - must);
  return fields.filter((f) => f.box.required || free-- > 0);
}

/** The boxes that this person fills. A guest never gets a box that the owner hides. Nobody is asked for a fixed value or for a key that the program picks, and a phone never sends them. */
export const fieldsFor = ({ fields, rowKey }: Form, role: 'owner' | 'staff' | 'guest') =>
  fields.filter((f) => !f.hiddenFor.includes(role) && f.fixed === undefined && !(rowKey.picked && f.key === rowKey.box));
