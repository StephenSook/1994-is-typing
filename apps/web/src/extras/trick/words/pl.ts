// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Spróbuj to oszukać",
  lead: "{name} jest wpisywane jak zwykle. Ty przeszkadzasz.",
  byte: "Zmień jedną literę nowego nazwiska",
  gone: "Wyjmij nowy rekord z pliku",
  old: "Zmień rekord innego klienta",
  power: "Odetnij prąd podczas pisania",
  back: "Wstecz",
  soon: "Najpierw wpis jest wpisywany.",
  at: "Bajt {at} w {file}",
  out: "Bajty wyjęte z {file}: {n}",
  cut: "Prąd zgasł w polu {label}.",
  field: "Ta kontrola to znalazła. W pliku jest {found}. Miało być {asked}.",
  missing: "Ta kontrola to znalazła. Nowego rekordu nie ma w pliku.",
  row: "Ta kontrola to znalazła. Rekord klienta {row} nie jest taki jak przedtem.",
  check: "Ta kontrola to znalazła.",
  program: "Stary program nie mógł pracować dalej z tym plikiem.",
  nothing: "Z tej próby nic nie zostało.",
  again: "Tamtej próby nie zapisano. Wpis zostaje i jest wpisywany ponownie z czystej księgi.",
  through: "To przeszło. Telefon mówi, że zapisano, a to nieprawda. To nasz błąd.",
  before: "Przed",
  after: "Po",
} satisfies Record<Key, string>;
