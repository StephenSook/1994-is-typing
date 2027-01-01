// Saved is said over a receipt of these exact words. The form says which marks a box adds, and nothing else may differ.
import type { ReceiptView, Vals } from '@1994/contract';
import { expect, it } from 'vitest';
import map from '../../../../programs/sccv/map.json';
import { customer } from '../../src/app/programs/sccv';
import { agrees, isFor as isOf, type Sent } from '../../src/phone/match';

/** The two questions that every part of the page asks together (`judge`): does it agree with itself, and is it about this entry? */
const isFor: typeof isOf = (receipt, sent, form) => agrees(receipt, form) && isOf(receipt, sent, form);
const ID = '5fa9664a-42b8-4e89-b572-3596e1c9cede';
const words = { name: 'ANN', postcode: '13010000', state: 'SP' };
const box = (key: string, value: string) => ({ key, asked: value, shown: value, found: value });
/** The program picks the number of a new customer, and nobody asks for it. */
const NUMBER = { key: 'code', shown: '23', found: '23' };
/** The boxes of a form that nobody filled. In a new record the group comes from the form. */
const EMPTY = Object.fromEntries(customer.fields.filter((f) => f.key !== 'code').map((f) => [f.key, f.fixed ?? '']));
/** The form of a shop that keeps these boxes from a guest. */
const hiding = (...keys: string[]): typeof customer => ({ ...customer, fields: customer.fields.map((f) => (keys.includes(f.key) ? { ...f, hiddenFor: ['guest'] } : f)) });
/** A receipt that says these words three times, as the cloud writes it. */
const receipt = (said: Vals, more: Partial<ReceiptView> = {}): ReceiptView => ({
  jobId: ID, place: 'cloud', kind: 'add', rev: 2, device: 'Phone', file: 'CVBCLIEN.DBF', changedRowKey: '23', rowsBefore: 22, rowsAfter: more.kind === 'edit' ? 22 : 23, ms: 1, hidden: [],
  fields: Object.entries(more.kind === 'edit' ? said : { ...EMPTY, ...said }).map(([key, value]) => box(key, value)).concat(more.kind === 'edit' ? [] : [NUMBER as never]), ...more,
});
const add = (send: Vals): Sent => ({ kind: 'add', send });
const edit = (send: Vals, key = '23'): Sent => ({ kind: 'edit', send, row: { key } });
const whole = (send: Vals, said: Vals, more?: Partial<ReceiptView>) => agrees(receipt(said, more)) && isFor(receipt(said, more), add(send));

it('the same words are the same entry, in the cloud and in the practice copy', () => {
  expect(whole(words, words)).toBe(true);
  // The practice copy names every box, also the empty ones, and writes the marks of a pattern itself.
  expect(whole({ ...words, address: '', city: '', phone: '00195550101', rg: '1112223334', cic: '', birthday: '' }, {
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
  expect(agrees(receipt(all, { fields: shown })) && isFor(receipt(all, { fields: shown }), add(all))).toBe(true);
  // The practice copy writes them into the request too. In the cloud the request and the file are letter by letter what was sent.
  expect(whole(all, { ...words, ...said }, { place: 'practice' })).toBe(true);
  expect(whole(all, { ...words, ...said })).toBe(false);
});

it('a box that was sent and is not in the receipt is not agreement, whoever reads it', () => {
  for (const hidden of [[], ['city']]) {
    const without = (...keys: string[]) => { const r = receipt(words, { hidden }); return { ...r, fields: r.fields.filter((f) => ![...keys, ...hidden].includes(f.key)) }; };
    expect(isFor(without(), add(words), hiding(...hidden))).toBe(true);
    expect(isFor(without('state'), add(words), hiding(...hidden))).toBe(false);
    expect(isFor(without('name', 'postcode', 'state'), add(words), hiding(...hidden))).toBe(false);
  }
});

it('a cleared box needs a receipt that says it is empty', () => {
  const change = { kind: 'edit' } as const;
  expect(isFor(receipt({ name: 'ANN' }, change), edit({ name: 'ANN', city: '' }))).toBe(false);
  expect(isFor(receipt({ name: 'ANN', city: 'RECIFE' }, change), edit({ name: 'ANN', city: '' }))).toBe(false);
  expect(isFor(receipt({ name: 'ANN', city: '' }, change), edit({ name: 'ANN', city: '' }))).toBe(true);
});

it('a new record with words that nobody wrote is not this one', () => {
  expect(isFor(receipt({ ...words, city: 'RECIFE' }), add(words))).toBe(false);
  expect(isFor(receipt(words), add(words))).toBe(true);
  // An edit shows the change that was asked for and no other one. CONTRACT.md, "The key of a record in a receipt", at "An edit".
  expect(isFor(receipt({ ...words, city: 'RECIFE' }, { kind: 'edit' }), edit(words))).toBe(false);
  expect(isFor(receipt(words, { kind: 'edit' }), edit(words))).toBe(true);
});

it('the number that the program picked stands there whole, without being asked for, and nothing else does', () => {
  const good = (number: Record<string, unknown> | undefined, more: Partial<ReceiptView> = {}) => {
    const r = receipt(words, more);
    const said = { ...r, fields: [...r.fields.filter((f) => f.key !== 'code' && !r.hidden.includes(f.key)), ...(number ? [{ key: 'code', ...number }] : [])] } as ReceiptView;
    return agrees(said, hiding(...r.hidden)) && isFor(said, add(words), hiding(...r.hidden));
  };
  for (const hidden of [[], ['city']]) {
    expect(good(NUMBER, { hidden })).toBe(true);
    for (const number of [
      undefined, {}, { shown: '23' }, { found: '23' }, { shown: '24', found: '23' }, { shown: '24', found: '24' }, { shown: '', found: '' }, { shown: 'ANN', found: 'ANN' },
      { shown: '023', found: '023' }, { shown: ' 23', found: '23' }, { found: '23', notSeenOnScreen: true }, { asked: '23', shown: '23', found: '23' },
    ]) expect(good(number, { hidden }), `${hidden} ${JSON.stringify(number)}`).toBe(false);
  }
  // The same words as the key of the record do not help a key that is no number, or one that is too long for the column.
  for (const key of ['', 'ANN', '023', '0', '-1', '1'.repeat(99)]) expect(good({ shown: key, found: key }, { changedRowKey: key }), key).toBe(false);
  expect(good(NUMBER, { changedRowKey: undefined })).toBe(false);
  for (const key of ['city', 'discount']) expect(isFor({ ...receipt(words), fields: [...receipt(words).fields, { key, shown: 'N', found: 'N' }] }, add(words)), key).toBe(false);
});

it('a change is about the record that was changed, and about no other one', () => {
  const change = receipt({ name: 'ANN' }, { kind: 'edit' });
  expect(isFor(change, edit({ name: 'ANN' }))).toBe(true);
  expect(isFor(change, edit({ name: 'ANN' }, '24'))).toBe(false);
  expect(isFor({ ...change, changedRowKey: '24' }, edit({ name: 'ANN' }))).toBe(false);
  expect(isFor(change, { kind: 'edit', send: { name: 'ANN' } })).toBe(false);
  // Where the number of the record stands in the receipt, it is that number, in the file and on the screen.
  for (const code of ['23', '24']) expect(agrees({ ...change, fields: [...change.fields, box('code', code)] }), code).toBe(code === '23');
});

it('a receipt names the file that the form writes', () => {
  for (const file of [undefined, 'CVBOTHER.DBF']) {
    expect(isFor(receipt(words, { file }), add(words))).toBe(false);
    expect(isFor(receipt({ name: 'ANN' }, { kind: 'edit', file }), edit({ name: 'ANN' }))).toBe(false);
  }
});

it('an entry that was taken back needs its number, the number of its record, and one record less', () => {
  const OF = '0c6a1d8e-3f57-4c9b-8a61-2b7d5e4f1a02';
  const gone = receipt({}, { kind: 'undo', fields: [], changedRowKey: undefined, targetJobId: OF, goneRowKey: '23', rowsBefore: 23, rowsAfter: 22, laterJobsSame: true });
  const sent: Sent = { kind: 'undo', send: {}, of: OF, goneRow: '23' };
  expect(isFor(gone, sent)).toBe(true);
  for (const wrong of [{ targetJobId: ID }, { goneRowKey: '24' }, { rowsAfter: 23 }, { rowsAfter: 21 }, { rowsBefore: undefined, rowsAfter: undefined }, { file: undefined }]) expect(isFor({ ...gone, ...wrong }, sent), JSON.stringify(wrong)).toBe(false);
});

it('the number that the program picks is the key of the map', () => {
  expect(customer.rowKey).toEqual({ box: map.boxes.find((b) => b.column === map.keyColumn)!.key, picked: true });
});

it('one box said twice must say the same twice', () => {
  const twice = receipt(words);
  expect(isFor({ ...twice, fields: [...twice.fields, { key: 'name', asked: 'BOB', shown: 'BOB', found: 'BOB' }] }, add(words))).toBe(false);
});

it('hidden excuses what is not there, and never what stands there', () => {
  const all = receipt(words, { hidden: ['name'] });
  const rest = all.fields.filter((f) => f.key !== 'name');
  const said = (fields: ReceiptView['fields'], form = hiding('name')) => agrees({ ...all, fields }, form) && isFor({ ...all, fields }, add(words), form);
  expect(said(rest)).toBe(true);
  // The form keeps it from nobody, or only from somebody else.
  expect(said(rest, customer)).toBe(false);
  expect(said(rest, { ...customer, fields: customer.fields.map((f) => ({ ...f, hiddenFor: ['staff'] })) })).toBe(false);
  // It cannot be hidden and there.
  expect(said([...rest, box('name', 'ANN')])).toBe(false);
  // The finding of the phones: the words of somebody else under a receipt that hides something.
  const other = receipt({ ...words, name: 'BOB' }, { hidden: ['city'] });
  const shown = { ...other, fields: other.fields.filter((f) => f.key !== 'city') };
  expect(agrees(shown, hiding('city'))).toBe(true);
  expect(isFor(shown, add(words), hiding('city'))).toBe(false);
  // The number of the record is never hidden.
  expect(agrees({ ...receipt(words, { hidden: ['code'] }), fields: receipt(words).fields.filter((f) => f.key !== 'code') }, hiding('code'))).toBe(false);
});

it('a box that was hidden from the sender when the entry was taken is empty in the receipt, whatever the form hides today', () => {
  expect(whole(words, words)).toBe(true);
  const said = (change: object) => { const r = receipt(words); return isFor({ ...r, fields: r.fields.map((f) => (f.key === 'city' ? { ...f, ...change } : f)) }, add(words)); };
  expect(said({})).toBe(true);
  expect(said({ asked: 'RECIFE', shown: 'RECIFE', found: 'RECIFE' })).toBe(false);
});

it('what the old screen shows is held to the same letters and signs', () => {
  const whole = receipt(words);
  const said = (shown: string) => agrees({ ...whole, fields: whole.fields.map((f) => (f.key === 'name' ? { key: 'name', asked: 'A-B', shown, found: 'A-B' } : f)) });
  expect([said('A-B'), said('AB'), said('A B')]).toEqual([true, false, false]);
});
