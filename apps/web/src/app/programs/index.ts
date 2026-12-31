// The programs this page can show before the server sends a learned form of its own.
import type { Form, ProgramManifest, Vals } from '@1994/contract';
import type { Key } from '../../words';
import type { Translate } from '../../words/format';

export type ProgramNamed = Pick<ProgramManifest, 'id' | 'name' | 'country' | 'year' | 'yearProof'> & {
  /** What goes into boxes of a new record that nobody is asked for. */
  fixed?: Vals;
};

/** Common boxes have a word in every language. A box that is not in this list keeps the label that was learned with it. */
const FIELDS: Readonly<Record<string, Key>> = {
  name: 'fieldName', address: 'fieldAddress', city: 'fieldCity', phone: 'fieldPhone', postcode: 'fieldPostcode', state: 'fieldState',
  code: 'fieldCode', rg: 'fieldId', cic: 'fieldTax', birthday: 'fieldBirthday', group: 'fieldGroup',
};

/** The same form with its labels in the reader's language. The old program's own labels stay as they are. Its hints are English notes, and the checks of the form say the same things. */
export function inWords(form: Form, t: Translate): Form {
  const say = t as (key: Key) => string;
  return { ...form, name: form.id === 'customer' ? t('formCustomer') : form.name, fields: form.fields.map(({ hint, ...f }) => (FIELDS[f.key] ? { ...f, label: say(FIELDS[f.key]!) } : { ...f, hint })) };
}
