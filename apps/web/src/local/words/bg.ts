// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Записът вече не е в запазените файлове.",
  changed: "Записът е променен в старата програма.",
  hint: "Във файловете има промени, които не сме въвели ние. При възстановяване на копието те се губят.",
  unread: "Старият компютър спря, преди да успеем да го прочетем.",
  same: "В книгата има клиент със същите думи.",
} satisfies Record<Key, string>;
