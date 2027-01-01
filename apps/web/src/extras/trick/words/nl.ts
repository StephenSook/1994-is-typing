// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Probeer het te foppen",
  lead: "{name} wordt getypt zoals altijd. U komt ertussen.",
  byte: "Eén letter van de nieuwe naam wijzigen",
  gone: "Het nieuwe record uit het bestand halen",
  old: "Het record van een andere klant wijzigen",
  power: "De stroom uitzetten tijdens het typen",
  back: "Terug",
  soon: "Eerst wordt de invoer getypt.",
  at: "Byte {at} van {file}",
  out: "Bytes uit {file} gehaald: {n}",
  cut: "De stroom viel uit in het vak {label}.",
  field: "Deze controle vond het. In het bestand staat {found}. Gevraagd was {asked}.",
  missing: "Deze controle vond het. Het nieuwe record staat niet in het bestand.",
  row: "Deze controle vond het. Het record van klant {row} is niet zoals eerst.",
  check: "Deze controle vond het.",
  program: "Het oude programma kon met dit bestand niet verder.",
  nothing: "Van die poging is niets bewaard.",
  again: "Die poging is niet opgeslagen. De invoer blijft en wordt opnieuw getypt vanuit het schone boek.",
  through: "Dit kwam erdoor. De telefoon zegt opgeslagen, en dat is fout. De fout ligt bij ons.",
  before: "Voor",
  after: "Na",
} satisfies Record<Key, string>;
