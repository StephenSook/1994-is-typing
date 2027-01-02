// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Essayez de le tromper",
  lead: "{name} est tapé comme d'habitude. Vous vous en mêlez.",
  byte: "Changer une lettre du nouveau nom",
  gone: "Retirer la nouvelle fiche du fichier",
  old: "Changer la fiche d'un autre client",
  power: "Couper le courant pendant la frappe",
  back: "Retour",
  soon: "La saisie est d'abord tapée.",
  at: "Octet {at} de {file}",
  out: "Octets retirés de {file} : {n}",
  cut: "Le courant a été coupé dans la case {label}.",
  field: "Ce contrôle l'a trouvé. Le fichier dit {found}. Vous aviez demandé {asked}.",
  missing: "Ce contrôle l'a trouvé. La nouvelle fiche n'est pas dans le fichier.",
  row: "Ce contrôle l'a trouvé. La fiche du client {row} n'est plus comme avant.",
  check: "Ce contrôle l'a trouvé.",
  program: "L'ancien programme n'a pas pu continuer avec ce fichier.",
  nothing: "Rien de cet essai n'a été gardé.",
  again: "Cet essai n'a pas été enregistré. La saisie reste et est tapée de nouveau à partir du livre intact.",
  through: "C'est passé. Le téléphone dit enregistré, et c'est faux. La faute est la nôtre.",
  before: "Avant",
  after: "Après",
} satisfies Record<Key, string>;
