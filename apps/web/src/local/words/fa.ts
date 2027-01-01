// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "رکورد دیگر در فایل‌های نگه‌داشته‌شده نیست.",
  changed: "رکورد در برنامهٔ قدیمی تغییر کرده است.",
  hint: "در فایل‌ها تغییراتی هست که ما تایپ نکرده‌ایم. اگر نسخه را برگردانید، از بین می‌روند.",
  unread: "رایانهٔ قدیمی پیش از آنکه بتوانیم آن را بخوانیم متوقف شد.",
  same: "یک مشتری با همین کلمات در دفتر هست.",
} satisfies Record<Key, string>;
