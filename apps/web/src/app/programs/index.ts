// The programs this page can show before the server sends a learned form of its own.
import type { Form, ProgramManifest } from '@1994/contract';
import type { Key } from '../../words';
import type { Translate } from '../../words/format';

export type ProgramNamed = Pick<ProgramManifest, 'id' | 'name' | 'country' | 'year' | 'yearProof'>;

/** Common boxes have a word in every language. A box that is not in this list keeps the label that was learned with it. */
const FIELDS: Readonly<Record<string, Key>> = {
  name: 'fieldName', address: 'fieldAddress', city: 'fieldCity', phone: 'fieldPhone', postcode: 'fieldPostcode', state: 'fieldState',
  id: 'fieldId', tax: 'fieldTax', birthday: 'fieldBirthday', group: 'fieldGroup',
};

/** The same form with its labels in the reader's language. The old program's own labels stay as they are. */
export function inWords(form: Form, t: Translate): Form {
  const say = t as (key: Key) => string;
  return { ...form, name: form.id === 'customer' ? t('formCustomer') : form.name, fields: form.fields.map((f) => (FIELDS[f.key] ? { ...f, label: say(FIELDS[f.key]!) } : f)) };
}
