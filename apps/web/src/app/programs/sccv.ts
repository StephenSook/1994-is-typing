// S.C.C.V., the program of the guest shop. Its form comes from programs/sccv, where it was read from the running program and proven.
import type { Form, Vals } from '@1994/contract';
import learned from '../../../../../programs/sccv/form.json';
import { country, id, name, year, yearProof } from '../../../../../programs/sccv/manifest.json';

/**
 * Two boxes that nobody is asked for.
 * code: the number of a new customer is the next free one. A person cannot know it, so the machine that types finds it.
 * group: S opens a second form that no map types yet, so N goes in.
 */
const NOT_ASKED = new Set(['code', 'group']);
const fixed: Vals = { group: 'N' };
/** The key column of the map. No phone sends it, so a receipt shows what the machine found and nothing that was asked. */
const byMachine: ReadonlySet<string> = new Set(['code']);

const form = learned as unknown as Form;
export const customer: Form = { ...form, fields: form.fields.map((f) => (NOT_ASKED.has(f.key) ? { ...f, hiddenFor: ['owner', 'staff', 'guest'] } : f)) };
export const sccv = { id, name, country, year, yearProof, fixed, byMachine };
