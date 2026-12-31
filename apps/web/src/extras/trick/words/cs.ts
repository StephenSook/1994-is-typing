// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Zkuste ho oklamat",
  lead: "{name} se zapíše jako vždy. Vy do toho zasáhnete.",
  byte: "Změnit jedno písmeno nového jména",
  gone: "Vyjmout nový záznam ze souboru",
  old: "Změnit záznam jiného zákazníka",
  power: "Vypnout proud během psaní",
  back: "Zpět",
  soon: "Nejdřív se záznam napíše.",
  at: "Bajt {at} v {file}",
  out: "Bajty vyjmuté z {file}: {n}",
  cut: "Proud vypadl v poli {label}.",
  field: "Tato kontrola to našla. V souboru je {found}. Zadáno bylo {asked}.",
  missing: "Tato kontrola to našla. Nový záznam v souboru není.",
  row: "Tato kontrola to našla. Záznam zákazníka {row} není jako předtím.",
  check: "Tato kontrola to našla.",
  program: "Starý program s tímto souborem nemohl pokračovat.",
  nothing: "Z toho pokusu nezůstalo nic.",
  again: "Ten pokus se neuložil. Záznam zůstává a píše se znovu z čisté knihy.",
  through: "Tohle prošlo. Telefon hlásí uloženo, a to je špatně. Je to naše chyba.",
  before: "Před",
  after: "Po",
} satisfies Record<Key, string>;
