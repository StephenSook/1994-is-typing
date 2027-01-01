// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Versuchen Sie, es zu täuschen",
  lead: "{name} wird wie immer getippt. Sie kommen dazwischen.",
  byte: "Einen Buchstaben des neuen Namens ändern",
  gone: "Den neuen Eintrag aus der Datei nehmen",
  old: "Den Eintrag eines anderen Kunden ändern",
  power: "Beim Tippen den Strom abschalten",
  back: "Zurück",
  soon: "Zuerst wird der Eintrag getippt.",
  at: "Byte {at} in {file}",
  out: "Aus {file} entfernte Bytes: {n}",
  cut: "Der Strom fiel im Feld {label} aus.",
  field: "Diese Prüfung hat es gefunden. In der Datei steht {found}. Verlangt war {asked}.",
  missing: "Diese Prüfung hat es gefunden. Der neue Eintrag ist nicht in der Datei.",
  row: "Diese Prüfung hat es gefunden. Der Eintrag von Kunde {row} ist nicht wie vorher.",
  check: "Diese Prüfung hat es gefunden.",
  program: "Das alte Programm konnte mit dieser Datei nicht weitermachen.",
  nothing: "Von diesem Versuch wurde nichts behalten.",
  again: "Dieser Versuch wurde nicht gespeichert. Der Eintrag bleibt und wird vom sauberen Buch aus neu getippt.",
  through: "Das kam durch. Das Telefon sagt gespeichert, und das ist falsch. Der Fehler liegt bei uns.",
  before: "Vorher",
  after: "Nachher",
} satisfies Record<Key, string>;
