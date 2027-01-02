// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Записи больше нет в сохранённых файлах.",
  changed: "Запись изменили в старой программе.",
  hint: "В файлах есть изменения, которые ввели не мы. При восстановлении копии они пропадут.",
  unread: "Старый компьютер остановился раньше, чем мы смогли его прочитать.",
  same: "В книге есть клиент с теми же словами.",
} satisfies Record<Key, string>;
