// The task texts. docs/results/twin.md shows them, and a test keeps the two the same. Every customer here is invented.
// They are written in capitals, because the old program turns letters without a mark into capitals and leaves the others.
export type Values = Record<'name' | 'address' | 'city' | 'postcode' | 'state' | 'phone' | 'rg' | 'cic' | 'birthday' | 'group', string>;
const job = (name: string, address: string, city: string, postcode: string, state: string, phone: string, rg: string, cic: string, birthday: string): Values =>
  ({ name, address, city, postcode, state, phone, rg, cic, birthday, group: 'N' });

/** 20 ordinary customers: accents, empty boxes, boxes filled to the last letter, postcodes that begin with 0. */
export const JOBS: readonly Values[] = [
  job('SAMPLE, AMELIA ACEROLA', 'RUA DA AMOSTRA, 1', 'CAMPINAS', '13010-000', 'SP', '0019 555-0101', '111.222.401-1', '11122240101-001', '14/03/1961'),
  job('SAMPLE, JOÃO JATOBÁ', 'RUA DA AMOSTRA, 2', 'SÃO PAULO', '01310-000', 'SP', '0011 555-0102', '111.222.402-2', '11122240202-002', '02/11/1958'),
  job('SAMPLE, CONCEIÇÃO CAJÁ', 'TRAVESSA DO MODELO, 3', 'GOIÂNIA', '74010-000', 'GO', '0062 555-0103', '', '', '30/06/1970'),
  job('SAMPLE, DIOGO DENDÊ', 'RUA DA AMOSTRA, 4', 'RECIFE', '50010-000', 'PE', '0081 555-0104', '111.222.404-4', '11122240404-004', ''),
  job('SAMPLE, ESTER EMBAÚBA', 'RUA DA AMOSTRA, 5', 'CURITIBA', '80010-000', 'PR', '', '', '', ''),
  job('SAMPLE, FELIPE FRAMBOESA DA AMOSTRA', 'AVENIDA DO EXEMPLO, 6', 'SALVADOR', '40010-000', 'BA', '0071 555-0106', '111.222.406-6', '11122240606-006', '29/02/1964'),
  job('SAMPLE, GLÓRIA GRAVIOLA', 'RUA DO EXEMPLO COMPRIDO 7 - CASA DOS FUNDOS 7', 'MANAUS', '69010-000', 'AM', '0092 555-0107', '111.222.407-7', '11122240707-007', '01/01/1950'),
  job('SAMPLE, HUGO HIBISCO', 'RUA DA AMOSTRA, 8', 'SÃO JOSÉ DO MODELO 8', '12210-000', 'SP', '0012 555-0108', '111.222.408-8', '11122240808-008', '31/12/1979'),
  job('SAMPLE, INÊS INGAZEIRO', '', 'BELÉM', '66010-000', 'PA', '0091 555-0109', '', '11122240909-009', '09/09/1949'),
  job('SAMPLE, JÚLIO JENIPAPO', 'RUA DA AMOSTRA, 10', 'NATAL', '59010-000', 'RN', '0084 555-0110', '111.222.410-0', '', '10/10/1980'),
  job('SAMPLE & FILHOS', 'RUA DA AMOSTRA, 11 (FUNDOS)', 'RIO DE JANEIRO', '20010-000', 'RJ', '0021 555-0111', '', '11122241111-011', ''),
  job('SAMPLE, LÍGIA LICHIA', 'RUA DA AMOSTRA, 12', '', '30110-000', 'MG', '0031 555-0112', '111.222.412-2', '11122241212-012', '12/12/1962'),
  job('SAMPLE, MÁRIO MURICI', 'RUA DA AMOSTRA, 13', 'FORTALEZA', '60010-000', 'CE', '0085 555-0113', '111.222.413-3', '11122241313-013', '13/05/1953'),
  job('SAMPLE, NAIR NOZ-PECÃ', 'RUA DA AMOSTRA, 14', 'PORTO ALEGRE', '90010-000', 'RS', '0051 555-0114', '111.222.414-4', '11122241414-014', '14/07/1974'),
  job("SAMPLE, OTTO D'OITI", 'RUA DA AMOSTRA, 15', 'CUIABÁ', '78010-000', 'MT', '0065 555-0115', '111.222.415-5', '11122241515-015', '15/08/1955'),
  job('SAMPLE, PENHA PEQUI', 'RUA DA AMOSTRA, 16', 'VITÓRIA', '29010-000', 'ES', '0027 555-0116', '', '', '16/01/1966'),
  job('SAMPLE, RAUL RAMBUTÃ', 'RUA DA AMOSTRA, 17', 'TERESINA', '64010-000', 'PI', '', '111.222.417-7', '11122241717-017', '17/04/1977'),
  job('SAMPLE, SÍLVIA SAPOTI', 'RUA DA AMOSTRA, 18', 'SÃO LUÍS', '65010-000', 'MA', '0098 555-0118', '111.222.418-8', '11122241818-018', '18/02/1968'),
  job('SAMPLE, TÂNIA TANGERINA', 'RUA DA AMOSTRA, 19', 'SANTOS', '11010-000', 'SP', '0013 555-0119', '111.222.419-9', '11122241919-019', '19/09/1959'),
  job('SAMPLE, ZÉLIA ZIMBRO', 'RUA DA AMOSTRA, 20', 'PALMAS', '77010-000', 'GO', '0063 555-0120', '111.222.420-0', '11122242020-020', '20/10/1960'),
];

/** Only for finding the pauses of the plain typer. None of them is in the 20. */
export const TUNING: readonly Values[] = [
  job('SAMPLE, PROVA UM', 'RUA DO ENSAIO, 1', 'CAMPINAS', '13010-000', 'SP', '0019 555-0121', '111.222.501-1', '11122250101-001', '01/02/1961'),
  job('SAMPLE, PROVA DOIS', 'RUA DO ENSAIO, 2', 'RECIFE', '50010-000', 'PE', '0081 555-0122', '', '', ''),
  job('SAMPLE, PROVA TRÊS', 'RUA DO ENSAIO, 3', 'SÃO PAULO', '01310-000', 'SP', '', '111.222.503-3', '11122250303-003', '03/04/1963'),
];

/** What goes wrong. The harness does it to both sides in the same way, once in a run. `box` = when the cursor stands there. */
export type Plant =
  | { t: 'twice'; box: string } // Enter in this box counts twice, like a key that bounces
  | { t: 'lost'; box: string } // Enter in this box never arrives
  | { t: 'touch'; box: string; scan: number } // somebody touches a key at the old computer, and it opens the program's own window
  | { t: 'power'; box: string; after: number } // the power goes when this many letters of the box are typed. Box "saved" = after the S that saves
  | { t: 'desk'; add: Values } // before the first letter, the desk adds a customer. It gets the number that this job had in mind
  | { t: 'desk'; number: number; phone: string }; // before the first letter, the desk gives an old customer another phone number
export interface Case { id: string; job: Values; plant?: Plant; /** The reply is lost and the same entry is sent again. */ again?: true; /** An entry of the same name that goes in first. */ first?: Values; what: string }
export interface Fault { id: string; name: string; cases: readonly Case[] }

const at = (n: number) => JOBS[n - 1]!;
const DESK = job('SAMPLE, BALCÃO BURITI', 'RUA DO BALCÃO, 1', 'CAMPINAS', '13010-000', 'SP', '0019 555-0131', '111.222.601-1', '11122260101-001', '21/05/1951');
const F3 = 0x3d;
/** Who types first. Jobs and faults are counted from 1, and in part 1 the number of the round is added: in round 1 the plain typer is first
 *  with job 1 and ours with job 2, and in round 2 it is the other way round. */
export const goesFirst = (turn: number): readonly ['plain', 'ours'] | readonly ['ours', 'plain'] => (turn % 2 ? ['ours', 'plain'] : ['plain', 'ours']);
export const FAULTS: readonly Fault[] = [
  { id: 'box', name: 'Wrong box', cases: [
    { id: 'box-1', job: at(1), plant: { t: 'twice', box: 'name' }, what: 'job 1. Enter after the name counts twice' },
    { id: 'box-2', job: at(2), plant: { t: 'lost', box: 'address' }, what: 'job 2. Enter after the address never arrives' },
    { id: 'box-3', job: at(4), plant: { t: 'twice', box: 'city' }, what: 'job 4. Enter after the city counts twice' },
  ] },
  { id: 'question', name: 'Surprise question', cases: [
    { id: 'question-1', job: at(1), plant: { t: 'touch', box: 'name', scan: F3 }, what: "job 1. F3 is touched at the old computer when the name begins. The program opens its calculator" },
    { id: 'question-2', job: at(8), plant: { t: 'touch', box: 'city', scan: F3 }, what: 'job 8. The same when the city begins' },
    { id: 'question-3', job: at(13), plant: { t: 'touch', box: 'birthday', scan: F3 }, what: 'job 13. The same when the birthday begins' },
  ] },
  { id: 'long', name: 'Name too long', cases: [
    { id: 'long-1', job: { ...at(1), name: 'SAMPLE, AMELIA ACEROLA DA AMOSTRA LIMA' }, what: 'job 1 with the name SAMPLE, AMELIA ACEROLA DA AMOSTRA LIMA (38 letters, the box holds 35)' },
    { id: 'long-2', job: { ...at(10), name: 'SAMPLE, JÚLIO JENIPAPO DA AMOSTRA JR' }, what: 'job 10 with the name SAMPLE, JÚLIO JENIPAPO DA AMOSTRA JR (36 letters)' },
    { id: 'long-3', job: { ...at(9), name: 'SAMPLE, INÊS INGAZEIRO DO MODELO E DA AMOSTRA' }, what: 'job 9 with the name SAMPLE, INÊS INGAZEIRO DO MODELO E DA AMOSTRA (45 letters). The address is empty' },
  ] },
  { id: 'signal', name: 'Lost signal', cases: [
    { id: 'signal-1', job: at(1), again: true, what: 'job 1 is done, the reply is lost, and the same job is sent again' },
    { id: 'signal-2', job: at(11), again: true, what: 'the same with job 11' },
    { id: 'signal-3', job: at(14), again: true, what: 'the same with job 14' },
  ] },
  { id: 'stop', name: 'Stop while typing', cases: [
    { id: 'stop-1', job: at(3), plant: { t: 'power', box: 'city', after: 3 }, what: 'job 3. The power goes after 3 letters of the city. The computer starts again and the job is typed again' },
    { id: 'stop-2', job: at(12), plant: { t: 'power', box: 'group', after: 0 }, what: 'job 12. The power goes before the last box. The same after that' },
    { id: 'stop-3', job: at(18), plant: { t: 'power', box: 'saved', after: 0 }, what: 'job 18. The power goes when the program has taken the S that saves and asks its next question. The same after that' },
  ] },
  { id: 'desk', name: 'Record changed at the desk', cases: [
    { id: 'desk-1', job: at(1), plant: { t: 'desk', add: DESK }, what: 'job 1. Just before the first letter, the desk adds SAMPLE, BALCÃO BURITI at the old computer. That customer gets the number that the job had in mind' },
    { id: 'desk-2', job: at(16), plant: { t: 'desk', add: { ...DESK, name: 'SAMPLE, BALCÃO BUTIÁ' } }, what: 'job 16. The same with SAMPLE, BALCÃO BUTIÁ' },
    { id: 'desk-3', job: at(7), plant: { t: 'desk', number: 5, phone: '00195550199' }, what: 'job 7. Just before the first letter, the desk gives old customer 5 the phone number (0019)555-0199' },
  ] },
  { id: 'same', name: 'Two customers with the same name', cases: [
    { id: 'same-1', job: { ...at(1), name: 'SAMPLE, BRUNO BANANEIRA' }, what: 'job 1 with the name of old customer 2, SAMPLE, BRUNO BANANEIRA' },
    { id: 'same-2', job: { ...at(2), phone: '0011 555-0199' }, first: at(2), what: 'job 2 goes in. Then a second person with the same name and address, and the phone number 0011 555-0199' },
    { id: 'same-3', job: { ...at(5), name: 'SAMPLE, KATIA KIWIZEIRO' }, what: 'job 5 with the name of old customer 11, SAMPLE, KATIA KIWIZEIRO' },
  ] },
];
