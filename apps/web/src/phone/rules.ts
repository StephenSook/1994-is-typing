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

function numberValue(written: string, rule: NumberRule | undefined, reader: Reader, mask: string | undefined) {
  if (rule?.stored !== 'dbf-N') return 'unsupported';
  // The program prints the marks of a pattern itself, so they may be written or left out.
  // A dash in front or behind is a minus, unless the pattern has it there.
  const minus = (/^\s*[-\u2212]/.test(written) && mask?.[0] !== '-') || (!!mask && !mask.includes('-') && /[-\u2212]\s*$/.test(written));
  if (minus && !reader.allowMinus) return 'minus';
  const raw = mask && !rule.places ? (minus ? '-' : '') + written.replace(/[^\p{L}\p{N}]/gu, '') : written;
  const match = /^(-?\d+)(?:([.,])(\d+))?$/.exec(raw);
  if (!match) return 'number';
  const fraction = match[3] ?? '';
  if (fraction.length === 3 && match[2] !== rule.decimal) return 'number';
  if (fraction.length > rule.places) return 'places';
  // Avoid a floating point round trip, including for long account balances.
  // A number in the old file has no zeros in front.
  const value = match[1]!.replace(/^(-?)0+(?=\d)/, '$1') + (rule.places ? rule.decimal + fraction.padEnd(rule.places, '0') : '');
  return { value, shown: value };
}

// Intl can read a Persian date but cannot construct one. Find the day that reads back exactly.
function persianDate(year: number, month: number, day: number) {
  const format = new Intl.DateTimeFormat('en', {
    timeZone: 'UTC', calendar: 'persian', year: 'numeric', month: 'numeric', day: 'numeric',
  });
  if (format.resolvedOptions().calendar !== 'persian') return;
  const target = year * 10000 + month * 100 + day;
  const dayMs = 86400000;
  let low = Date.UTC(600, 0, 1) / dayMs;
  let high = Date.UTC(11000, 0, 1) / dayMs;
  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const date = new Date(mid * dayMs);
    const parts = Object.fromEntries(format.formatToParts(date).map(p => [p.type, Number(p.value)]));
    const read = parts.year! * 10000 + parts.month! * 100 + parts.day!;
    if (read === target) return date;
    if (read < target) low = mid + 1;
    else high = mid - 1;
  }
}

function dateValue(raw: string, rule: DateRule | undefined, reader: Reader) {
  if (!rule) return 'unsupported';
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
  if (year < 1 || year > 9999) return 'date';
  const date = rule.calendar === 'persian' ? persianDate(year, month, day) : new Date(0);
  if (!date) return 'date';
  if (rule.calendar !== 'persian') {
    date.setUTCFullYear(year - (rule.calendar === 'buddhist' ? 543 : 0), month - 1, day);
    if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return 'date';
  }
  const word = new Intl.DateTimeFormat(reader.locale ?? 'en', { timeZone: 'UTC', calendar: rule.calendar, month: 'short' }).format(date);
  const values = { d: get('d').padStart(2, '0'), m: get('m').padStart(2, '0'), y: String(year).padStart(4, '0').slice(-rule.yearDigits) };
  const value = [...rule.order].map(k => values[k as keyof typeof values]).join('/');
  return { value, shown: [day, word, year].join(' ') };
}

function masked(value: string, pattern: string, formatted: boolean) {
  const chars = [...value];
  let at = 0;
  let shown = '';
  let literals = '';
  for (const slot of pattern) {
    if (!'9AX'.includes(slot)) {
      literals += slot;
      if (formatted && chars[at] === slot) at++;
      continue;
    }
    if (at === chars.length) return shown;
    const c = chars[at++]!;
    if ((slot === '9' && !/\d/.test(c)) || (slot === 'A' && !/\p{L}/u.test(c))) return null;
    shown += literals + c;
    literals = '';
  }
  return at === chars.length ? shown + literals : null;
}

/** A number stands at the right end of its pattern. */
function fromRight(digits: string, pattern: string) {
  const left = [...digits];
  const shown = [...pattern].reverse().map((slot) => (!left.length ? '' : slot === '9' || left.at(-1) === slot ? left.pop()! : slot)).reverse().join('');
  return left.length ? null : shown;
}

/** Does the old program take this letter in this box? */
export function takes({ box }: Field, text: TextRule): (letter: string) => boolean {
  const plain = [text.input, text.screen, text.storage].some(map => map.proof === 'none');
  const fits = (c: string) => (!plain || /^[A-Za-z0-9 ]$/.test(c)) && text.provenLetters.includes(c);
  return (letter) => [...(box.letters === 'capitals' ? letter.toUpperCase() : letter)].every(fits);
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
    : field.kind === 'number' ? numberValue(raw, box.number, reader, box.mask) : null;
  if (typeof formatted === 'string') problems.push({ code: formatted });
  else if (formatted) ({ value, shown } = formatted);
  // The program prints the marks of a pattern itself. So a number may be written with its own marks or spaces.
  else if (box.mask && !box.mask.includes('X')) value = value.replace(/[^\p{L}\p{N}]/gu, '');
  if ((field.kind === 'choice' || box.choices) && !box.choices?.includes(value)) problems.push({ code: 'choice' });

  const known = takes(field, text);
  [...(formatted && typeof formatted !== 'string' ? value : raw)].forEach((letter, at) => {
    if (!known(letter)) problems.push({ code: 'letter', at, letter });
  });
  // Each approved DOS table entry is one byte. Mask literals are printed by the program.
  const bytes = [...value].length;
  if (bytes > box.maxBytes) problems.push({ code: 'length', bytes, limit: box.maxBytes });
  if (box.mask) {
    const preview = field.kind === 'number' ? fromRight(value, box.mask) : masked(value, box.mask, !!formatted);
    if (preview === null) problems.push({ code: 'mask' });
    else if (field.kind !== 'date') shown = preview;
  }
  return { send: problems.length ? null : value, shown, problems };
}
