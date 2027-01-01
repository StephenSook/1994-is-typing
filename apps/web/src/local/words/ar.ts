// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "لم يعد السجل موجودًا في الملفات المحفوظة.",
  changed: "تم تغيير السجل في البرنامج القديم.",
  hint: "في الملفات تغييرات لم نكتبها نحن. إذا أعدت النسخة فستضيع.",
  unread: "توقف الحاسوب القديم قبل أن نتمكن من قراءته.",
} satisfies Record<Key, string>;
