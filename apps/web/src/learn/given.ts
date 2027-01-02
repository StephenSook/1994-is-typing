// What a person has to give about this one program before anything can start. The rest of this folder knows no program.
import type { Given } from './copy';

/** Each yes is for one key on exactly one screen of S.C.C.V. at one step of the work, on the given day. Our AI agent looked at each screen and said yes, no person did.
 *  Nobody allowed a key in the second window that comes after an S for the consortium, so what stands behind it is not in the map. */
const yes = ([
  ['133daa814ef5648a4ee8de74e61fe31c', 'Enter'], // the menu of the customers, on its first line: the way to the form
  ['dce3e8c5c0ed6c4013fd28fe47487451', 'Esc'], // the empty form
  ['133daa814ef5648a4ee8de74e61fe31c', 'Esc'], // the menu of the customers, on the way out
  ['de583c6b5e26ecf1950073e8dcb4ed21', 'Enter'], // the box of the code
  ['e8464aa9ef7624195680ba9696825ad5', '=S'], // Codigo novo! Deseja cadastrar (S/N)?
  ['e49494ffca78d495ac37ebb661c94b20', 'Enter'], ['e49494ffca78d495ac37ebb661c94b20', 'Backspace'], ['e49494ffca78d495ac37ebb661c94b20', 'End'], // the other boxes
  ['95300593f7e8280998afaff8430c7145', '=S'], // Os dados estao corretos (S/N)? At the end of the walk,
  ['a10528ea18e7deb396f6ee71631ebb40', '=S'], // and the same question at the save
  ['62da4a4c4b999943db5dc9a744ea5b7c', '=N'], // Deseja continuar (S/N)? The whole record stands there, and it comes after an N for the consortium
  ['9de477660deea511808d2b8e6980873b', 'Esc'], // the menu of the customers again, after the save
  ['02b14c3931e0a57eab4c657fe090d139', 'Enter'], // the menu of the customers in a new start, on the way to a saved record
  ['86d778282e42f8d43334c3e72a5e7509', 'Enter'], // the box of the code again, at the look for a saved record
] as const).map(([screen, key]) => ({ screen, key }));

export const given: Given = { lines: ['set CLIPPER=F40', 'SCCV.EXE'], table: 'cp860', keyboard: 'po 860', language: 'pt', menu: ['Enter'], day: '01-01-2027', yes,
  // "Go on?" can mean anything, so the rules do not answer it. This names only the letter. The yes above allows it on that one screen.
  answers: [{ question: '<F1>-Espaco de Disco <F2>-Calculadora <ALT>+<X>-Sair / Mensagens..: Deseja continuar (S/N)?', answer: 'N' }] };
export const program = { program: 'sccv', form: 'new-record', name: '' };
