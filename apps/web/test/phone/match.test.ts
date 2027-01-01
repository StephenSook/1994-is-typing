// Saved is said over a receipt of these exact words. The form says which marks a box adds, and nothing else may differ.
import type { ReceiptView, Vals } from '@1994/contract';
import { expect, it } from 'vitest';
import map from '../../../../programs/sccv/map.json';
import { sccv } from '../../src/app/programs/sccv';
import { agrees, isFor } from '../../src/phone/match';

const ID = '5fa9664a-42b8-4e89-b572-3596e1c9cede';
const words = { name: 'ANN', postcode: '13010000', state: 'SP' };
/** A receipt that says these words three times, as the cloud writes it. */
const receipt = (said: Vals, more: Partial<ReceiptView> = {}): ReceiptView => ({
  jobId: ID, place: 'cloud', kind: 'add', rev: 2, device: 'Phone', rowsBefore: 22, rowsAfter: 23, ms: 1, hidden: false,
  fields: Object.entries(said).map(([key, value]) => ({ key, asked: value, shown: value, found: value })), ...more,
});
const whole = (send: Vals, said: Vals, more?: Partial<ReceiptView>) => agrees(receipt(said, more)) && isFor(receipt(said, more), send);

it('the same words are the same entry, in the cloud and in the practice copy', () => {
  expect(whole(words, words)).toBe(true);
  // The practice copy names every box, also the empty ones, and writes the marks of a pattern itself.
  expect(whole({ ...words, phone: '00195550101', rg: '1112223334' }, {
    ...words, address: '', city: '', phone: '(0019)555-0101', rg: '111.222.333-4', cic: '           -', birthday: '', group: 'N',
  }, { place: 'practice' })).toBe(true);
});

it.each([
  ['a dash in a name', { name: 'A-B' }, { name: 'AB' }],
  ['a dot in an address', { address: 'RUA 1.5' }, { address: 'RUA 15' }],
  ['a space inside a name', { name: 'ANN LEE' }, { name: 'ANNLEE' }],
  ['a comma in a name', { name: 'LEE, ANN' }, { name: 'LEE ANN' }],
  ['a zero in front of an address', { address: '007 WAY' }, { address: '7 WAY' }],
  ['only signs', { address: '---' }, { address: '...' }],
  ['a zero in front of a telephone number', { phone: '00195550101' }, { phone: '195550101' }],
  ['a sign that is not one of the pattern', { phone: '00195550101' }, { phone: '0019/555/0101' }],
  ['a small letter', { name: 'ANN' }, { name: 'Ann' }],
] as [string, Vals, Vals][])('%s counts', (_, sent, said) => {
  for (const place of ['cloud', 'practice'] as const) expect(whole({ ...words, ...sent }, { ...words, ...said }, { place }), place).toBe(false);
});

it.each([
  ['the dash of a postcode', { postcode: '13010000' }, { postcode: '13010-000' }],
  ['the zeros in front of a postcode', { postcode: '01310100' }, { postcode: '1310100' }],
  ['the marks of a telephone number', { phone: '00195550101' }, { phone: '(0019)555-0101' }],
  ['the spaces at the end of a column', { name: 'ANN' }, { name: 'ANN   ' }],
] as [string, Vals, Vals][])('%s is what the form says the program does', (_, sent, said) => {
  const all = { ...words, ...sent };
  const shown = receipt(all).fields.map((f) => (f.key in said ? { ...f, shown: said[f.key]! } : f));
  expect(agrees(receipt(all, { fields: shown })) && isFor(receipt(all, { fields: shown }), all)).toBe(true);
  // The practice copy writes them into the request too. In the cloud the request and the file are letter by letter what was sent.
  expect(whole(all, { ...words, ...said }, { place: 'practice' })).toBe(true);
  expect(whole(all, { ...words, ...said })).toBe(false);
});

it('a box that was sent and is not in the receipt is not agreement, whoever reads it', () => {
  for (const hidden of [false, true]) {
    expect(isFor(receipt({ name: 'ANN', postcode: '13010000' }, { hidden }), words)).toBe(false);
    expect(isFor(receipt({}, { hidden }), words)).toBe(false);
  }
});

it('a cleared box needs a receipt that says it is empty', () => {
  const edit = { kind: 'edit', rowsAfter: 22 } as const;
  expect(isFor(receipt({ name: 'ANN' }, edit), { name: 'ANN', city: '' })).toBe(false);
  expect(isFor(receipt({ name: 'ANN', city: 'RECIFE' }, edit), { name: 'ANN', city: '' })).toBe(false);
  expect(isFor(receipt({ name: 'ANN', city: '' }, edit), { name: 'ANN', city: '' })).toBe(true);
});

it('a new record with words that nobody wrote is not this one', () => {
  expect(isFor(receipt({ ...words, city: 'RECIFE' }), words)).toBe(false);
  // The number of a customer is found by the machine, and nobody is asked for it.
  expect(isFor(receipt({ ...words, code: '77' }), words)).toBe(true);
  // A change names only its own boxes. The rest of the record is what it was.
  expect(isFor(receipt({ ...words, city: 'RECIFE' }, { kind: 'edit' }), words)).toBe(true);
});

it('the number that the machine found stands there without being asked for, and nothing else does', () => {
  const said = (...more: ReceiptView['fields']) => { const r = receipt(words); return { ...r, fields: [...r.fields, ...more] }; };
  const good = (r: ReceiptView) => agrees(r) && isFor(r, words);
  expect(good(said({ key: 'code', shown: '23', found: '23' }))).toBe(true);
  for (const box of [{ shown: '24', found: '23' }, { shown: '23' }, { found: '23' }, { shown: '', found: '' }, {}]) expect(good(said({ key: 'code', ...box })), JSON.stringify(box)).toBe(false);
  for (const key of ['group', 'city', 'discount']) expect(good(said({ key, shown: 'N', found: 'N' })), key).toBe(false);
  // A phone that did send a number needs the whole evidence for it.
  expect(isFor(said({ key: 'code', shown: '23', found: '23' }), { ...words, code: '23' })).toBe(false);
  expect(isFor(said({ key: 'code', asked: '23', shown: '23', found: '23' }), { ...words, code: '23' })).toBe(true);
});

it('the box of the machine is the key of the map', () => {
  expect([...sccv.byMachine]).toEqual(map.boxes.filter((b) => b.column === map.keyColumn).map((b) => b.key));
});

it('one box said twice must say the same twice', () => {
  const twice = receipt(words);
  expect(isFor({ ...twice, fields: [...twice.fields, { key: 'name', asked: 'BOB', shown: 'BOB', found: 'BOB' }] }, words)).toBe(false);
});

it('hidden excuses what is not there, and never what stands there', () => {
  const rest = receipt(words, { hidden: true }).fields.slice(1);
  const said = (box: Partial<(typeof rest)[number]>) => agrees({ ...receipt(words, { hidden: true }), fields: [{ key: 'name', ...box }, ...rest] });
  expect(said({})).toBe(true);
  expect(said({ asked: 'ANN' })).toBe(true);
  expect(said({ shown: 'ANN' })).toBe(true);
  expect(said({ asked: 'ANN', found: 'BOB' })).toBe(false);
  expect(said({ asked: 'ANN', shown: 'BOB' })).toBe(false);
  expect(said({ found: 'BOB', shown: 'ANN' })).toBe(false);
  // The finding of the phones: the words of somebody else under a receipt that hides something.
  expect(whole(words, { ...words, name: 'BOB' }, { hidden: true })).toBe(false);
});

it('what the old screen shows is held to the same letters and signs', () => {
  const said = (shown: string) => agrees({ ...receipt(words), fields: [{ key: 'name', asked: 'A-B', shown, found: 'A-B' }] });
  expect([said('A-B'), said('AB'), said('A B')]).toEqual([true, false, false]);
});
