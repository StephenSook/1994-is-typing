// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "La fiche n'est plus dans les fichiers gardés.",
  changed: "La fiche a été changée dans l'ancien programme.",
  hint: "Les fichiers contiennent des changements que nous n'avons pas tapés. Si vous remettez la copie, ils sont perdus.",
  unread: "L'ancien ordinateur s'est arrêté avant que nous puissions le lire.",
  same: "Un client avec les mêmes mots est dans le livre.",
} satisfies Record<Key, string>;
