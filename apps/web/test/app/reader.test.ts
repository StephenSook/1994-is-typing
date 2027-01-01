import { Form } from '@1994/contract';
import { expect, it } from 'vitest';
import { exampleFor } from '../../src/app/example';
import { customer } from '../../src/app/programs/sccv';
import { dateTyped, fieldsFor, firstBoxes, keysFor, latinDigits, readerFor } from '../../src/app/reader';
import { yesOrNo } from '../../src/app/yesOrNo';
import { check } from '../../src/phone/rules';
import { form as recorded } from '../phone/recorded';

const field = (key: string) => customer.fields.find((f) => f.key === key)!;

it('the form of the guest shop is a form of the contract', () => {
  expect(() => Form.parse(customer)).not.toThrow();
});

it('the person writes a date in the order of their own country', () => {
  expect(readerFor('en', 'en-US')).toEqual({ locale: 'en-US', order: 'mdy' });
  expect(readerFor('en', 'en-GB').order).toBe('dmy');
  expect(readerFor('de', 'en-US')).toEqual({ locale: 'de', order: 'dmy' });
  expect(readerFor('hu', 'hu-HU').order).toBe('ymd');
  expect(readerFor('fa', 'fa-IR').order).toBe('ymd');
});

it('a number pad without a slash can still write a date', () => {
  const type = (keys: string, order: 'dmy' | 'mdy' | 'ymd') => [...keys].reduce((was, key) => dateTyped(was, was + key, order), '');
  expect(type('14031961', 'dmy')).toBe('14/03/1961');
  expect(type('19610314', 'ymd')).toBe('1961/03/14');
  expect(type('3/2/2027', 'dmy')).toBe('3/2/2027');
  expect(type('14/03/1961', 'dmy')).toBe('14/03/1961');
  // Taking letters away never fights with the person.
  expect(dateTyped('14/03/', '14/03', 'dmy')).toBe('14/03');
  expect(dateTyped('', '14 March', 'dmy')).toBe('14 March');
});

it('a digit too many stays in the box, and the date is refused until the person takes it out', () => {
  const birthday = field('birthday');
  for (const [order, pasted, seen] of [['dmy', '140319619', '14/03/19619'], ['mdy', '0314196112', '03/14/196112'], ['ymd', '196103149', '1961/03/149']] as const) {
    expect(dateTyped('', pasted, order)).toBe(seen);
    expect(check(birthday, customer.text, seen, { order }).problems).toContainEqual({ code: 'date' });
  }
  expect(dateTyped('14/03/1961', '14/03/19619', 'dmy')).toBe('14/03/19619');
});

it('digits of another script become 0 to 9', () => {
  expect(latinDigits('\u06f0\u06f1\u06f9 \u0660\u0665\u0669 \u0966\u096f 0459 a')).toBe('019 059 09 0459 a');
});

/** The zero of every script with digits of its own, from Unicode 17. The nine that follow it are 1 to 9. */
const ZEROS = [
  0x30, 0x660, 0x6f0, 0x7c0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xde6, 0xe50, 0xed0, 0xf20, 0x1040, 0x1090, 0x17e0,
  0x1810, 0x1946, 0x19d0, 0x1a80, 0x1a90, 0x1b50, 0x1bb0, 0x1c40, 0x1c50, 0xa620, 0xa8d0, 0xa900, 0xa9d0, 0xa9f0, 0xaa50, 0xabf0, 0xff10, 0x104a0,
  0x10d30, 0x10d40, 0x11066, 0x110f0, 0x11136, 0x111d0, 0x112f0, 0x11450, 0x114d0, 0x11650, 0x116c0, 0x116d0, 0x116da, 0x11730, 0x118e0, 0x11950,
  0x11bf0, 0x11c50, 0x11d50, 0x11da0, 0x11de0, 0x11f50, 0x16130, 0x16a60, 0x16ac0, 0x16b50, 0x16d70, 0x1ccf0, 0x1d7ce, 0x1d7d8, 0x1d7e2, 0x1d7ec,
  0x1d7f6, 0x1e140, 0x1e2f0, 0x1e4f0, 0x1e5f1, 0x1e950, 0x1fbf0,
];

it('every decimal digit of Unicode becomes the right digit', () => {
  const right = new Map(ZEROS.flatMap((zero) => [...Array(10).keys()].map((n) => [zero + n, String(n)] as const)));
  const wrong: string[] = [];
  let digits = 0;
  for (let code = 0; code <= 0x10ffff; code++) {
    const letter = String.fromCodePoint(code);
    if (!/\p{Nd}/u.test(letter)) continue;
    digits++;
    // A digit that is newer than the table has no value to compare with. Then the table needs a new line.
    if (latinDigits(letter) !== right.get(code)) wrong.push(`${code.toString(16)} gave ${latinDigits(letter)}, not ${right.get(code)}`);
  }
  expect(wrong).toEqual([]);
  expect(digits).toBeGreaterThanOrEqual(600);
});

it('a postcode in mathematical digits stays the same postcode', () => {
  expect(latinDigits('\u{1d7d9}\u{1d7db}\u{1d7d8}\u{1d7d9}\u{1d7d8}-\u{1d7d8}\u{1d7d8}\u{1d7d8}')).toBe('13010-000');
});

it('each box opens the right keys', () => {
  expect(keysFor(field('name'))).toBe('text');
  expect(keysFor(field('phone'))).toBe('tel');
  expect(keysFor(field('postcode'))).toBe('numeric');
  expect(keysFor(field('state'))).toBe('text');
  expect(keysFor(field('birthday'))).toBe('numeric');
  expect(keysFor(recorded.fields.find((f) => f.kind === 'number')!)).toBe('decimal');
});

it('two letters of the old language become yes and no', () => {
  expect(yesOrNo('S', field('group'), customer)).toBe('yes');
  expect(yesOrNo('N', field('group'), customer)).toBe('no');
  expect(yesOrNo('S', { ...field('group'), box: { ...field('group').box, choices: ['S', 'M', 'L'] } }, customer)).toBeUndefined();
  expect(yesOrNo('S', field('group'), { oldLanguage: 'en' })).toBeUndefined();
});

it('four boxes are seen first, and never fewer than the ones that must be filled in', () => {
  expect(firstBoxes(fieldsFor(customer, 'guest')).map((f) => f.key)).toEqual(['name', 'address', 'postcode', 'state']);
  const must = (keys: string[]) => fieldsFor(customer, 'guest').map((f) => ({ ...f, box: { ...f.box, required: keys.includes(f.key) } }));
  expect(firstBoxes(must(['birthday'])).map((f) => f.key)).toEqual(['name', 'address', 'city', 'birthday']);
  expect(firstBoxes(must(fieldsFor(customer, 'guest').map((f) => f.key)))).toHaveLength(9);
});

it('a guest never gets a box that the owner hides', () => {
  const hidden = { ...customer, fields: customer.fields.map((f) => (f.key === 'cic' ? { ...f, hiddenFor: ['guest' as const] } : f)) };
  expect(fieldsFor(hidden, 'guest').map((f) => f.key)).not.toContain('cic');
  expect(fieldsFor(hidden, 'owner').map((f) => f.key)).toContain('cic');
});

it('every example fits the old boxes, in every order of dates and for any form', () => {
  for (const order of ['dmy', 'mdy', 'ymd'] as const) for (const form of [customer, recorded]) for (let turn = 0; turn < 4; turn++) {
    const values = exampleFor(form, form.fields, turn, { order });
    for (const f of form.fields) {
      expect(values[f.key], `${f.key} ${order}`).toBeTruthy();
      expect(check(f, form.text, values[f.key]!, { order }).problems).toEqual([]);
    }
    expect(values.name).toMatch(/^Sample/);
  }
});
