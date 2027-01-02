// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Запису більше немає у збережених файлах.",
  changed: "Запис змінили у старій програмі.",
  hint: "У файлах є зміни, які ввели не ми. Після відновлення копії вони зникнуть.",
  unread: "Старий комп'ютер зупинився раніше, ніж ми змогли його прочитати.",
  same: "У книзі є клієнт із тими самими словами.",
} satisfies Record<Key, string>;
