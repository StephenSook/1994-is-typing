import { FormMap } from '@1994/contract';
import { expect, test } from 'vitest';
import { approve, BOXES, checkBox, columnFor, keysFor, map, readBox, readColumn, shownFor } from '../../src/local/sccv';

const box = (key: string) => BOXES.find((b) => b.key === key)!;
const good = { name: 'João', state: 'sp', postcode: '13010-000' };

test('the map keeps the contract', () => {
  expect(FormMap.safeParse(map).error).toBeUndefined();
});

test('values become what the old file holds', () => {
  const { values } = approve({ ...good, phone: '0019 555-0101', postcode: '01310-000', birthday: '4.3.1961', rg: '', cic: '12345678901-234' });
  expect(values).toMatchObject({ name: 'JOÃO', state: 'SP', phone: '(0019)555-0101', postcode: '1310000', birthday: '04/03/61', rg: '   .   .   -', cic: '12345678901-234', group: 'N', address: '' });
});

test.each([
  ['name', '', 'required'], ['name', 'Łukasz', 'letter'], ['name', 'X'.repeat(36), 'length'], ['postcode', '', 'required'], ['state', 'AL', 'choice'], ['group', 'S', 'choice'],
  ['postcode', '123456789', 'mask'], ['postcode', '12a', 'number'], ['phone', '123456789012', 'mask'],
  ['birthday', '31/02/61', 'date'], ['birthday', '14/03/2001', 'date'], ['birthday', '14/03', 'date'],
])('%s refuses %j: %s', (key, value, code) => {
  expect(checkBox(box(key), value)).toMatchObject({ send: null, problems: [{ code }] });
  expect(approve({ ...good, [key]: value }).problem).toEqual({ key, code });
});

test('a field the form does not have is refused', () => {
  expect(approve({ ...good, balance: '1' }).problem).toEqual({ key: 'balance', code: 'unknown' });
});

test('the way in and the way back meet', () => {
  const { values } = approve({ ...good, phone: '00195550101', birthday: '14/03/61' });
  for (const b of BOXES) {
    expect(readBox(b, shownFor(b, values![b.key]!)), b.key).toBe(values![b.key]);
    expect(readColumn(b, columnFor(b, values![b.key]!)), b.key).toBe(values![b.key]);
  }
  expect(keysFor(box('phone'), values!.phone!)).toBe('00195550101');
  expect(keysFor(box('birthday'), values!.birthday!)).toBe('140361');
});
