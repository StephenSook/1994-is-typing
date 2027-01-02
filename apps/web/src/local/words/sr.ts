// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Запис више није у сачуваним датотекама.",
  changed: "Запис је промењен у старом програму.",
  hint: "У датотекама има промена које нисмо ми унели. Ако вратите копију, оне нестају.",
  unread: "Стари рачунар је стао пре него што смо могли да га прочитамо.",
  same: "У књизи постоји муштерија са истим речима.",
} satisfies Record<Key, string>;
