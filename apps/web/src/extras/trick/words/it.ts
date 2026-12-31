// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Prova a ingannarlo",
  lead: "{name} viene scritto come sempre. Tu ti metti in mezzo.",
  byte: "Cambia una lettera del nuovo nome",
  gone: "Togli il nuovo record dal file",
  old: "Cambia il record di un altro cliente",
  power: "Togli la corrente mentre scrive",
  back: "Indietro",
  soon: "Prima la voce viene scritta.",
  at: "Byte {at} di {file}",
  out: "Byte tolti da {file}: {n}",
  cut: "La corrente è saltata nella casella {label}.",
  field: "Questo controllo l'ha trovato. Il file dice {found}. Era stato chiesto {asked}.",
  missing: "Questo controllo l'ha trovato. Il nuovo record non è nel file.",
  row: "Questo controllo l'ha trovato. Il record del cliente {row} non è come prima.",
  check: "Questo controllo l'ha trovato.",
  program: "Il vecchio programma non è riuscito ad andare avanti con questo file.",
  nothing: "Di quel tentativo non è rimasto nulla.",
  again: "Quel tentativo non è stato salvato. La voce resta e viene scritta di nuovo dal libro pulito.",
  through: "Questo è passato. Il telefono dice salvato, ed è sbagliato. L'errore è nostro.",
  before: "Prima",
  after: "Dopo",
} satisfies Record<Key, string>;
