// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Intente engañarlo",
  lead: "{name} se escribe como siempre. Usted se entromete.",
  byte: "Cambiar una letra del nombre nuevo",
  gone: "Sacar el registro nuevo del archivo",
  old: "Cambiar el registro de otro cliente",
  power: "Cortar la luz mientras escribe",
  back: "Volver",
  soon: "Primero se escribe la entrada.",
  at: "Byte {at} de {file}",
  out: "Bytes sacados de {file}: {n}",
  cut: "La luz se cortó en la casilla {label}.",
  field: "Esta comprobación lo encontró. El archivo dice {found}. Se pidió {asked}.",
  missing: "Esta comprobación lo encontró. El registro nuevo no está en el archivo.",
  row: "Esta comprobación lo encontró. El registro del cliente {row} no está como antes.",
  check: "Esta comprobación lo encontró.",
  program: "El programa antiguo no pudo seguir con este archivo.",
  nothing: "No se guardó nada de ese intento.",
  again: "Ese intento no se guardó. La entrada se queda y se escribe otra vez desde el libro limpio.",
  through: "Esto pasó. El teléfono dice que se guardó, y está mal. El fallo es nuestro.",
  before: "Antes",
  after: "Después",
} satisfies Record<Key, string>;
