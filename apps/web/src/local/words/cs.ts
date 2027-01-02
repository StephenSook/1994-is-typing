// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Záznam už v uchovaných souborech není.",
  changed: "Záznam byl změněn ve starém programu.",
  hint: "V souborech jsou změny, které jsme nenapsali my. Po obnovení kopie se ztratí.",
  unread: "Starý počítač se zastavil dřív, než jsme ho mohli přečíst.",
  same: "V knize je zákazník se stejnými slovy.",
} satisfies Record<Key, string>;
