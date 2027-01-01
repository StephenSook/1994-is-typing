// What a person has to give about this one program before anything can start. The rest of this folder knows no program.
import type { Given } from './copy';

/** Each yes is for one key on exactly one screen of S.C.C.V. on the given day. Our AI agent looked at each screen and said yes, no person did.
 *  Nobody allowed a key in the second window that comes after an S for the consortium, so what stands behind it is not learned. */
const yes = ([
  ['33762826792165be30a37f929a81b0ab', 'Esc'], // the empty form
  ['fbc8f82eb5dbf91382084f7b6327026e', 'Esc'], // the menu of the customers, on the way out
  ['2323d1369ac39a978f69dfba7e418ec1', 'Enter'], // the box of the code
  ['d7391526cc3e0c898b654bb419376b4e', '=S'], // Codigo novo! Deseja cadastrar (S/N)?
  ['02ea50d937b4be5040765edbba59a581', 'Enter'], ['02ea50d937b4be5040765edbba59a581', 'Backspace'], ['02ea50d937b4be5040765edbba59a581', 'End'], // the other boxes
  ['6dbf531519744bd88f4f744cc956a7a0', '=S'], // Os dados estao corretos (S/N)?
] as const).map(([screen, key]) => ({ screen, key }));

export const given: Given = { lines: ['set CLIPPER=F40', 'SCCV.EXE'], table: 'cp860', keyboard: 'po 860', language: 'pt', menu: ['Enter'], day: '01-01-2027', yes,
  // It comes after an N for the consortium. "Go on?" can mean anything, so the rules do not answer it.
  answers: [{ question: '<F1>-Espaco de Disco <F2>-Calculadora <ALT>+<X>-Sair / Mensagens..: Deseja continuar (S/N)?', answer: 'N' }] };
export const program = { program: 'sccv', form: 'new-record', name: '' };
