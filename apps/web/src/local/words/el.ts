// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Η εγγραφή δεν υπάρχει πια στα αρχεία που κρατήθηκαν.",
  changed: "Η εγγραφή άλλαξε στο παλιό πρόγραμμα.",
  hint: "Τα αρχεία έχουν αλλαγές που δεν πληκτρολογήσαμε εμείς. Με την επαναφορά του αντιγράφου χάνονται.",
  unread: "Ο παλιός υπολογιστής σταμάτησε πριν προλάβουμε να τον διαβάσουμε.",
} satisfies Record<Key, string>;
