// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "A rekord már nincs a megőrzött fájlokban.",
  changed: "A rekordot a régi programban megváltoztatták.",
  hint: "A fájlokban olyan változások vannak, amelyeket nem mi írtunk be. A visszaállítással elvesznek.",
  unread: "A régi számítógép leállt, mielőtt kiolvashattuk volna.",
  same: "A könyvben van egy ügyfél ugyanezekkel a szavakkal.",
} satisfies Record<Key, string>;
