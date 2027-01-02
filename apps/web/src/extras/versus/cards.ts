// Who is typed in. Every person here is invented, as the word Sample and the 555 numbers say. No card has a letter that is missing on an English keyboard,
// so nobody loses time over a mark, and no postcode starts with 0, because the old program cannot keep one that does.
export type Card = Readonly<Record<'name' | 'address' | 'city' | 'postcode' | 'state' | 'phone' | 'rg' | 'cic', string>>;
export type Way = 'hand' | 'form';
export interface Turn { /** Which card. 0 is the one for a visitor. */ card: number; first: Way }

const card = (name: string, address: string, city: string, postcode: string, state: string, phone: string, rg = '', cic = ''): Card => ({ name, address, city, postcode, state, phone, rg, cic });
export const CARDS: readonly Card[] = [
  card('Sample, Rosa', '12 Rua do Exemplo', 'Campinas', '13010-000', 'SP', '0019 555-0140'),
  card('Sample, Amelia Acerola', '1 Rua da Amostra', 'Campinas', '13010-000', 'SP', '0019 555-0141', '111.222.701-1', '11122270101-001'),
  card('Sample, Bruno Buriti', '2 Rua da Amostra', 'Recife', '50010-000', 'PE', '0081 555-0142'),
  card('Sample, Clara Cupua', '3 Travessa do Modelo', 'Salvador', '40010-000', 'BA', '0071 555-0143', '111.222.703-3'),
  card('Sample, Diogo Damasco', '4 Rua da Amostra', 'Curitiba', '80010-000', 'PR', '0041 555-0144', '111.222.704-4', '11122270404-004'),
  card('Sample, Ester Embauba', '', 'Natal', '59010-000', 'RN', '0084 555-0145'),
  card('Sample, Felipe Framboesa', '6 Avenida do Exemplo', 'Manaus', '69010-000', 'AM', '0092 555-0146', '111.222.706-6', '11122270606-006'),
  card('Sample, Gloria Graviola', '7 Rua do Modelo', 'Santos', '11010-000', 'SP', '0013 555-0147'),
  card('Sample, Hugo Hibisco', '8 Rua da Amostra', 'Fortaleza', '60010-000', 'CE', '', '111.222.708-8', '11122270808-008'),
  card('Sample, Ines Inga', '9 Rua do Exemplo', 'Teresina', '64010-000', 'PI', '0086 555-0149', '', '11122270909-009'),
  card('Sample, Julio Jenipapo', '10 Rua da Amostra', 'Porto Alegre', '90010-000', 'RS', '0051 555-0150', '111.222.710-0', '11122271010-010'),
  card('Sample & Filhos', '11 Rua da Amostra (Fundos)', 'Rio de Janeiro', '20010-000', 'RJ', '0021 555-0151'),
  card('Sample, Ligia Lichia', '12 Rua do Modelo', '', '30110-000', 'MG', '0031 555-0152', '111.222.712-2'),
  card('Sample, Mario Murici', '13 Rua da Amostra', 'Campinas', '13020-000', 'SP', '0019 555-0153', '111.222.713-3', '11122271313-013'),
  card('Sample, Nair Nectarina', '14 Travessa do Exemplo', 'Olinda', '53010-000', 'PE', '0081 555-0154', '', '11122271414-014'),
  card('Sample, Otto Oiti', '15 Rua da Amostra', 'Londrina', '86010-000', 'PR', '0043 555-0155'),
  card('Sample, Penha Pequi', '16 Rua do Modelo', 'Niteroi', '24010-000', 'RJ', '0021 555-0156', '111.222.716-6', '11122271616-016'),
  card('Sample, Raul Rambuta', '17 Avenida da Amostra', 'Feira do Modelo', '44010-000', 'BA', '0075 555-0157', '111.222.717-7'),
  card('Sample, Silvia Sapoti', '18 Rua do Exemplo', 'Contagem', '32010-000', 'MG', '0031 555-0158', '111.222.718-8', '11122271818-018'),
  card('Sample, Tania Tangerina', '', 'Pelotas', '96010-000', 'RS', '0053 555-0159', '', '11122271919-019'),
  card('Sample, Zelia Zimbro', '20 Rua da Amostra', 'Sobral', '62010-000', 'CE', '0088 555-0160', '111.222.720-0', '11122272020-020'),
];

/** The order of the series comes out of this number, so nobody could choose one that looks better. */
export const MIX = 1994;
/** mulberry32: the same numbers on every computer. */
function numbers(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
/** Fisher and Yates. */
function mixed<T>(list: readonly T[], next: () => number): T[] {
  const all = [...list];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [all[i], all[j]] = [all[j]!, all[i]!]; }
  return all;
}
/** The 20 cards of a whole series: first the cards are mixed, then which side goes first. Half of them go by hand first. */
export const SERIES: readonly Turn[] = (() => {
  const next = numbers(MIX);
  const cards = mixed(CARDS.slice(1).map((_, i) => i + 1), next);
  const firsts = mixed(cards.map((_, i): Way => (i % 2 ? 'form' : 'hand')), next);
  return cards.map((card, i) => ({ card, first: firsts[i]! }));
})();
/** The turn with this number, from 1. Turn 0 is the one of a visitor: the short card, by hand first. */
export const turnAt = (n: number): Turn => (n < 1 ? { card: 0, first: 'hand' } : SERIES[(n - 1) % SERIES.length]!);
