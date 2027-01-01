// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Il record non è più nei file conservati.",
  changed: "Il record è stato cambiato nel vecchio programma.",
  hint: "I file contengono modifiche che non abbiamo scritto noi. Se rimette la copia, vanno perse.",
  unread: "Il vecchio computer si è fermato prima che potessimo leggerlo.",
  same: "Nel libro c'è un cliente con le stesse parole.",
} satisfies Record<Key, string>;
