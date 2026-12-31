// Data for the workshop page only: the recorded example form, and real screens of the old program.
// The product never imports this file.
import { Form, type LiveEvent } from '@1994/contract';
import recordedForm from '@1994/contract/recorded/shapes/form.json';
import type { OldPicture } from '../desk/types';
import run from './sample-run.json';

const bytes = (data: string) => Uint8Array.from(atob(data), (c) => c.charCodeAt(0));

const [name, address, phone] = recordedForm.value.fields as [Form['fields'][number], Form['fields'][number], Form['fields'][number], ...Form['fields']];
const text = (key: string, label: string, oldLabel: string, at: [number, number, number], column: string, mask?: string): Form['fields'][number] => ({
  key, label, oldLabel, kind: 'text', hiddenFor: [],
  box: { key, screen: 'customer', at, column, required: false, maxBytes: at[2], letters: 'capitals', readBack: mask ? 'masked' : 'trimmed', mask },
});

/** The recorded form, with the boxes where the real screens have them, plus the two boxes the brief asks for. */
export const sampleForm: Form = Form.parse({
  ...recordedForm.value,
  fields: [
    { ...name, box: { ...name.box, at: [9, 22, 35], maxBytes: 35 } },
    { ...address, oldLabel: 'Endereco', box: { ...address.box, at: [10, 22, 45], maxBytes: 45 } },
    text('city', 'City', 'Cidade', [11, 22, 20], 'CIDADE'),
    { ...phone, box: { ...phone.box, at: [14, 22, 14] } },
    text('tax', 'Tax number', 'CIC', [16, 22, 15], 'CIC', '99999999999-999'),
  ],
});

/** The same invented person as on the recorded screens. */
export const sampleValues = { name: 'Sample, Maria', address: '12 Rua do Exemplo', city: 'Campinas', phone: '0019 555 0101', tax: '11122233344000' };

export interface SamplePicture { name: string; event: LiveEvent; picture: OldPicture }

/** The recorded messages, put together the way a page does it. */
export const samplePictures: readonly SamplePicture[] = (() => {
  const out: SamplePicture[] = [];
  let now: OldPicture | undefined;
  for (const { name: step, event } of run.frames as { name: string; event: LiveEvent }[]) {
    if (event.t !== 'screen') continue;
    if (event.full) now = { rows: event.rows, cols: 80, frame: event.frame, cells: bytes(event.cells), colours: bytes(event.colours), cursor: event.cursor };
    else if (now) {
      const cells = now.cells.slice();
      const colours = now.colours.slice();
      for (const part of event.changed) { cells.set(bytes(part.cells), part.row * 80); colours.set(bytes(part.colours), part.row * 80); }
      now = { ...now, frame: event.frame, cells, colours, cursor: event.cursor };
    }
    if (now) out.push({ name: step, event, picture: now });
  }
  return out;
})();
