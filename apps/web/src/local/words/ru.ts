// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Записи больше нет в сохранённых файлах.",
  changed: "Запись изменили в старой программе.",
  hint: "В файлах есть изменения, которые ввели не мы. При восстановлении копии они пропадут.",
} satisfies Record<Key, string>;
