// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Próbálja becsapni",
  lead: "{name} beírása a szokott módon megy. Ön közbelép.",
  byte: "Az új név egy betűjének átírása",
  gone: "Az új rekord kivétele a fájlból",
  old: "Egy másik ügyfél rekordjának átírása",
  power: "Áramszünet gépelés közben",
  back: "Vissza",
  soon: "Először a gép beírja a bejegyzést.",
  at: "{at}. bájt, {file}",
  out: "Kivett bájtok ({file}): {n}",
  cut: "Az áram a(z) {label} mezőnél ment el.",
  field: "Ez az ellenőrzés megtalálta. A fájlban ez áll: {found}. Ezt kérte: {asked}.",
  missing: "Ez az ellenőrzés megtalálta. Az új rekord nincs a fájlban.",
  row: "Ez az ellenőrzés megtalálta. A(z) {row}. ügyfél rekordja nem olyan, mint előtte.",
  check: "Ez az ellenőrzés megtalálta.",
  program: "A régi program nem tudott továbbmenni ezzel a fájllal.",
  nothing: "Abból a próbából semmi sem maradt meg.",
  again: "Az a próba nem lett mentve. A bejegyzés megmarad, és a tiszta könyvből újra beírja a gép.",
  through: "Ez átment. A telefon szerint mentve van, és ez hibás. A hiba a miénk.",
  before: "Előtte",
  after: "Utána",
} satisfies Record<Key, string>;
