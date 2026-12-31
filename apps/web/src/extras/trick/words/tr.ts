// A draft: no reader of this language has checked it.
import type { Key } from './en';

export default {
  open: "Kandırmayı deneyin",
  lead: "{name} her zamanki gibi yazılır. Siz araya girersiniz.",
  byte: "Yeni adın bir harfini değiştir",
  gone: "Yeni kaydı dosyadan çıkar",
  old: "Başka bir müşterinin kaydını değiştir",
  power: "Yazarken elektriği kes",
  back: "Geri",
  soon: "Önce giriş yazılır.",
  at: "Bayt {at}, {file}",
  out: "{file} içinden çıkarılan bayt: {n}",
  cut: "Elektrik {label} kutusunda kesildi.",
  field: "Bu kontrol onu buldu. Dosyada {found} yazıyor. İstenen {asked} idi.",
  missing: "Bu kontrol onu buldu. Yeni kayıt dosyada yok.",
  row: "Bu kontrol onu buldu. {row} numaralı müşterinin kaydı eskisi gibi değil.",
  check: "Bu kontrol onu buldu.",
  program: "Eski program bu dosyayla devam edemedi.",
  nothing: "O denemeden hiçbir şey tutulmadı.",
  again: "O deneme kaydedilmedi. Giriş duruyor ve temiz defterden yeniden yazılıyor.",
  through: "Bu geçti. Telefon kaydedildi diyor ve bu yanlış. Hata bizim.",
  before: "Önce",
  after: "Sonra",
} satisfies Record<Key, string>;
