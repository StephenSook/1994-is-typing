// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "El registro ya no está en los archivos guardados.",
  changed: "El registro se cambió en el programa antiguo.",
  hint: "Los archivos tienen cambios que nosotros no escribimos. Si vuelve a poner la copia, se pierden.",
  unread: "El ordenador antiguo se paró antes de que pudiéramos leerlo.",
} satisfies Record<Key, string>;
