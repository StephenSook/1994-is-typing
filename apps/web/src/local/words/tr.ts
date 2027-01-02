// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  gone: "Kayıt artık saklanan dosyalarda yok.",
  changed: "Kayıt eski programda değiştirildi.",
  hint: "Dosyalarda bizim yazmadığımız değişiklikler var. Kopya geri yüklenirse kaybolurlar.",
  unread: "Eski bilgisayar, biz onu okuyamadan durdu.",
  same: "Defterde aynı sözcüklerle bir müşteri var.",
} satisfies Record<Key, string>;
