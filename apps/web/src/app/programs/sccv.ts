// S.C.C.V., the program of the guest shop. Its form comes from programs/sccv, where it was read from the running program and proven.
import type { Form } from '@1994/contract';
import learned from '../../../../../programs/sccv/form.json';
import { country, id, name, year } from '../../../../../programs/sccv/manifest.json';

/**
 * Nobody is asked for two of its boxes, and the form says so. `rowKey`: the number of a new customer is the next free one, so the machine that
 * types finds it. `fixed`: S for the buying group opens a second form that no map types yet, so the database puts N in.
 */
export const customer = learned as unknown as Form;
/** The proof of the year is a long note in its manifest. Here it only has to be there, and test/app/sccv.test.ts looks that it is. */
export const sccv = { id, name, country, year, yearProof: 'manifest.json' };
