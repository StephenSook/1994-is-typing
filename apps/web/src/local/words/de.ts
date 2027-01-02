// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Der Eintrag steht nicht mehr in den behaltenen Dateien.",
  changed: "Der Eintrag wurde am alten Programm geändert.",
  hint: "Die Dateien enthalten Änderungen, die nicht wir getippt haben. Beim Wiederherstellen gehen sie verloren.",
  unread: "Der alte Computer ging aus, bevor wir ihn lesen konnten.",
  same: "Ein Kunde mit denselben Angaben steht im Buch.",
} satisfies Record<Key, string>;
