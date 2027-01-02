// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "O registro não está mais nos arquivos guardados.",
  changed: "O registro foi mudado no programa antigo.",
  hint: "Os arquivos têm mudanças que nós não digitamos. Se você colocar a cópia de volta, elas se perdem.",
  unread: "O computador antigo parou antes que pudéssemos lê-lo.",
  same: "Há um cliente com as mesmas palavras no livro.",
} satisfies Record<Key, string>;
