// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Rekordu nie ma już w zachowanych plikach.",
  changed: "Rekord został zmieniony w starym programie.",
  hint: "W plikach są zmiany, których nie wpisaliśmy. Po przywróceniu kopii przepadną.",
  unread: "Stary komputer zatrzymał się, zanim mogliśmy go odczytać.",
  same: "W książce jest klient z tymi samymi słowami.",
} satisfies Record<Key, string>;
