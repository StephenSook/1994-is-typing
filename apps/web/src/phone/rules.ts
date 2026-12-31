import type { DateRule, Field, NumberRule, TextRule } from '@1994/contract';

export interface Reader {
  order?: DateRule['order'];
  locale?: string;
  allowMinus?: boolean;
}

type Problem =
  | { code: 'required' | 'mask' | 'choice' | 'date' | 'century' | 'number' | 'minus' | 'places' | 'unsupported' }
  | { code: 'letter'; at: number; letter: string }
  | { code: 'length'; bytes: number; limit: number };

export interface Checked {
  send: string | null;
  shown: string;
  problems: Problem[];
}

function numberValue(raw: string, rule: NumberRule | undefined, reader: Reader) {
  if (rule?.stored !== 'dbf-N') return 'unsupported';
  if (raw.startsWith('-') && !reader.allowMinus) return 'minus';
  const match = /^(-?\d+)(?:[.,](\d+))?$/.exec(raw);
  if (!match) return 'number';
  const fraction = match[2] ?? '';
  if (fraction.length > rule.places) return 'places';
  // Avoid a floating point round trip, including for long account balances.
  const value = match[1]! + (rule.places ? rule.decimal + fraction.padEnd(rule.places, '0') : '');
  return { value, shown: value };
}

function dateValue(raw: string, rule: DateRule | undefined, reader: Reader) {
  if (!rule || rule.calendar === 'persian') return 'unsupported';
  const parts = raw.split(/[./-]/);
  const order = reader.order ?? rule.order;
  if (parts.length !== 3) return 'date';
  const get = (part: string) => parts[order.indexOf(part)]!;
  const y = get('y');
  if (!/^(\d{2}|\d{4})$/.test(y) || !/^\d{1,2}$/.test(get('m')) || !/^\d{1,2}$/.test(get('d'))) return 'date';
  let year = Number(y);
  const month = Number(get('m'));
  const day = Number(get('d'));
  if (y.length === 2 || rule.yearDigits === 2) {
    if (!rule.century) return 'century';
    const start = rule.century.from;
    const resolved = start + ((year - start) % 100 + 100) % 100;
    if (y.length === 4 && year !== resolved) return 'century';
    year = resolved;
  }
  const date = new Date(0);
  date.setUTCFullYear(year - (rule.calendar === 'buddhist' ? 543 : 0), month - 1, day);
  if (year < 1 || year > 9999 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return 'date';
  const word = new Intl.DateTimeFormat(reader.locale ?? 'en', { timeZone: 'UTC', calendar: rule.calendar, month: 'short' }).format(date);
  const digits = [day, month, year].map(n => String(n).padStart(2, '0'));
  const values = { d: digits[0], m: digits[1], y: String(year).padStart(4, '0').slice(-rule.yearDigits) };
  const value = [...rule.order].map(k => values[k as keyof typeof values]).join('/');
  return { value, shown: [day, word, year].join(' ') };
}

function masked(value: string, pattern: string) {
  const chars = [...value];
  let at = 0;
  let shown = '';
  for (const slot of pattern) {
    if (at === chars.length) break;
    if (!'9AX'.includes(slot)) {
      shown += slot;
      continue;
    }
    const c = chars[at++]!;
    if ((slot === '9' && !/\d/.test(c)) || (slot === 'A' && !/\p{L}/u.test(c))) return null;
    shown += c;
  }
  return at === chars.length ? shown : null;
}

export function check(field: Field, text: TextRule, raw: string, reader: Reader = {}): Checked {
  const { box } = field;
  const problems: Problem[] = [];
  if (!raw.trim()) {
    if (box.required) problems.push({ code: 'required' });
    return { send: problems.length ? null : '', shown: '', problems };
  }
  const capital = (s: string) => box.letters === 'capitals' ? s.toUpperCase() : s;
  let value = capital(raw);
  let shown = value;
  const formatted = field.kind === 'date' ? dateValue(raw, box.date, reader)
    : field.kind === 'number' ? numberValue(raw, box.number, reader) : null;
  if (typeof formatted === 'string') return { send: null, shown: raw, problems: [{ code: formatted }] };
  if (formatted) ({ value, shown } = formatted);
  if ((field.kind === 'choice' || box.choices) && !box.choices?.includes(value)) problems.push({ code: 'choice' });

  const plain = [text.input, text.screen, text.storage].some(map => map.proof === 'none');
  const fits = (c: string) => (!plain || /^[A-Za-z0-9 ]$/.test(c)) && text.provenLetters.includes(c);
  [...(formatted ? value : raw)].forEach((letter, at) => {
    if (!fits(letter) || ![...capital(letter)].every(fits)) problems.push({ code: 'letter', at, letter });
  });
  // Each approved DOS table entry is one byte. Mask literals are printed by the program.
  const bytes = [...value].length;
  if (bytes > box.maxBytes) problems.push({ code: 'length', bytes, limit: box.maxBytes });
  if (box.mask) {
    const preview = masked(value, box.mask);
    if (preview === null) problems.push({ code: 'mask' });
    else if (field.kind !== 'date') shown = preview;
  }
  return { send: problems.length ? null : value, shown, problems };
}
