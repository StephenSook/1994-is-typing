// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Het record staat niet meer in de bewaarde bestanden.",
  changed: "Het record is in het oude programma gewijzigd.",
  hint: "In de bestanden staan wijzigingen die wij niet hebben getypt. Bij terugzetten gaan ze verloren.",
} satisfies Record<Key, string>;
