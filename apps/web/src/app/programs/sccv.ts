// The customer form of SCCV, the program of the guest shop, until the server sends the learned form itself.
// Every place, length, pattern and column was read from the running program and from its file in spike 2a
// (rows and columns from 0, the file is CVBCLIEN.DBF). The letters are the ones that went in as one key,
// stood on the screen and came back the same from the saved file.
import type { BoxRule, Field, Form, LetterMap } from '@1994/contract';

const map: LetterMap = {
  table: 'cp860', tableSha: 'cf961b1029250876923555e4c303325a84da68c667b8d7c20ce1a3c583678620',
  proof: 'words', evidenceId: 'docs/spikes/2a.md', order: 'logical', shaped: false,
};
type More = Partial<Pick<BoxRule, 'required' | 'mask' | 'choices' | 'date'>> & { kind?: Field['kind'] };
const box = (key: string, label: string, oldLabel: string, at: BoxRule['at'], column: string, { kind = 'text', required = false, ...rule }: More = {}): Field => ({
  key, label, oldLabel, kind, hiddenFor: [],
  box: { key, screen: 'customer', at, column, required, maxBytes: at[2], letters: 'capitals', readBack: rule.mask ? 'masked' : 'trimmed', ...rule },
});

export const customer: Form = {
  id: 'customer', programId: 'sccv', version: 1, name: 'New customer', oldLanguage: 'pt',
  text: {
    input: map, screen: map, storage: map, keyboard: 'us 860',
    provenLetters: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,;:/-+*#%&()\'"!?@_=\u00c7\u00c3\u00d5\u00c1\u00c9\u00cd\u00d3\u00da\u00c2\u00ca\u00d4\u00c0\u00dc\u00e7\u00e3\u00f5\u00e1\u00e9\u00ed\u00f3\u00fa\u00e2\u00ea\u00f4\u00e0\u00fc',
  },
  fields: [
    box('name', 'Name', 'Nome', [9, 22, 35], 'NOMCLI', { required: true }),
    box('address', 'Address', 'Endereco', [10, 22, 45], 'ENDCLI'),
    box('city', 'City', 'Cidade', [11, 22, 20], 'CIDCLI'),
    box('phone', 'Phone', 'Telefone', [14, 22, 14], 'TELCLI', { mask: '(9999)999-9999' }),
    box('postcode', 'Postcode', 'CEP', [12, 22, 9], 'CEPCLI', { mask: '99999-999' }),
    box('state', 'State', 'U.F.', [13, 22, 2], 'UFCLI', { mask: 'AA' }),
    box('id', 'ID card', 'R.G.', [15, 22, 13], 'RGCLI', { mask: '999.999.999-9' }),
    box('tax', 'Tax number', 'CIC', [16, 22, 15], 'CICCLI', { mask: '99999999999-999' }),
    box('birthday', 'Birthday', 'Nascimento', [17, 22, 8], 'NASCLI', {
      kind: 'date', mask: '99/99/99',
      date: { order: 'dmy', yearDigits: 2, century: { from: 1900, evidenceId: 'docs/spikes/2a.md' }, calendar: 'gregory' },
    }),
    box('group', 'Savings group', 'Participa de Consorcio', [16, 64, 1], 'CONSOR', { kind: 'choice', choices: ['S', 'N'] }),
  ],
};

/** The year is the one its makers give. The program's own files name none, so nothing here says that they do. */
export const sccv = { id: 'sccv', name: 'SCCV', country: 'BR', year: 1994, yearProof: 'README.md of its repo: "originalmente em CA-Clipper Summer \'87 / DOS (1994)"' } as const;
