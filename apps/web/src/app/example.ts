// Invented people for "Use an example" and for the one entry that goes in by itself. Every name starts with "Sample",
// every phone number is a 555 number. They are typed for real, as any other entry.
import type { Field, Form, Vals } from '@1994/contract';
import { check, type Reader } from '../phone/rules';

const PEOPLE: readonly Vals[] = [
  { name: 'Sample, Maria', address: '12 Rua do Exemplo', city: 'Campinas', phone: '00195550101', postcode: '13010-000', state: 'SP', rg: '111.222.333-4', cic: '11122233344-000', birthday: '1961-03-14' },
  { name: 'Sample, Jo\u00e3o', address: '8 Rua da Amostra', city: 'Curitiba', phone: '00415550102', postcode: '80010-000', state: 'PR', rg: '222.333.444-5', cic: '22233344455-000', birthday: '1958-11-02' },
  { name: 'Sample, Celina', address: '40 Rua do Modelo', city: 'Recife', phone: '00815550103', postcode: '50010-000', state: 'PE', rg: '333.444.555-6', cic: '33344455566-000', birthday: '1970-07-21' },
];

const inOrder = (iso: string, order: string) => { const [y, m, d] = iso.split('-'); return [...order].map((k) => ({ y, m, d })[k]).join('/'); };

function guess(field: Field, order: string): string {
  const { box, kind } = field;
  if (box.choices) return box.choices.at(-1)!;
  if (kind === 'date') return inOrder('1994-05-16', order);
  if (kind === 'number') return '10';
  if (box.mask) return box.mask.replace(/[^9AX]/g, '').replace(/9/g, '5').replace(/[AX]/g, 'S');
  return 'Sample'.slice(0, box.maxBytes);
}

/** One whole example for any learned form. A person who does not fit a box gives way to a plain word that does. */
export function exampleFor(form: Pick<Form, 'text'>, fields: readonly Field[], turn: number, reader: Reader): Vals {
  const person = PEOPLE[turn % PEOPLE.length]!;
  const order = reader.order ?? 'dmy';
  const out: Vals = {};
  for (const field of fields) {
    const known = person[field.key];
    const own = known !== undefined && field.kind === 'date' ? inOrder(known, order) : known;
    const value = [own, guess(field, order)].find((v) => v !== undefined && !check(field, form.text, v, reader).problems.length);
    if (value !== undefined) out[field.key] = value;
  }
  return out;
}
