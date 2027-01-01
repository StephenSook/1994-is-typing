// @vitest-environment node
import { expect, it } from 'vitest';
import { RULES } from '../../src/extras/fit/rules';
import { say } from '../../src/setup/words';
import { en, type Key } from '../../src/setup/words/en';
import { languages } from '../../src/words';

const slots = (line: string) => line.match(/\{\w+\}/g)?.sort() ?? [];

it('every language of the site has every line, with the same places for words', async () => {
  expect(languages.length).toBe(20);
  for (const lang of languages.filter((l) => l !== 'en')) {
    const { default: words } = await import(`../../src/setup/words/${lang}.ts`) as { default: Record<Key, string> };
    expect(Object.keys(words), lang).toEqual(Object.keys(en));
    for (const key of Object.keys(en) as Key[]) {
      expect(slots(words[key]), `${lang} ${key}`).toEqual(slots(en[key]));
      expect(words[key].trim(), `${lang} ${key}`).not.toBe('');
      expect(words[key], `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u201c\u201d]/);
    }
    // The grid tells four marks apart by their words too.
    expect(new Set([words.markStops, words.markOpen, words.markSaid, words.markLooked]).size, lang).toBe(4);
    expect(new Set([words.stops, words.unknown, words.nothing]).size, lang).toBe(3);
    expect(words.removeFolder, lang).not.toBe(words.removeScreen);
    expect(say(lang, words).draft).toBe(true);
  }
  expect(say('ar', en).t('wFits', { what: 'A.EXE', n: 12, of: 500 })).toMatch(/\u2068\S+ KB\u2069/);
  expect(say('en', en).draft).toBe(false);
});

/** Praise of the pages before this one: "worth a try", "no fault found", "everything is here", each as it stood in that language. */
const PRAISE: Record<string, string[]> = {
  'en': ['Worth a try', 'no fault found', 'Everything is here'],
  'ar': ['يستحق التجربة', 'لم نجد خللا', 'كل شيء هنا'],
  'bg': ['Струва си да се опита', 'не открихме проблем', 'Всичко е тук'],
  'cs': ['Stojí za zkoušku', 'bez nalezené chyby', 'Všechno je tu'],
  'de': ['Einen Versuch wert', 'kein Fehler gefunden', 'Alles ist da'],
  'el': ['Αξίζει μια δοκιμή', 'δεν βρέθηκε πρόβλημα', 'Όλα είναι εδώ'],
  'es': ['Vale la pena probar', 'sin fallos encontrados', 'Está todo'],
  'fa': ['ارزش امتحان دارد', 'ایرادی پیدا نشد', 'همه چیز هست'],
  'fr': ['Ça vaut un essai', 'aucun défaut trouvé', 'Tout est là'],
  'he': ['שווה ניסיון', 'לא נמצאה תקלה', 'הכול כאן'],
  'hi': ['आज़माने लायक़', 'कोई कमी नहीं मिली', 'सब कुछ है'],
  'hu': ['Érdemes kipróbálni', 'nem találtunk hibát', 'Minden megvan'],
  'it': ['Vale la pena provare', 'nessun difetto trovato', 'C\'è tutto'],
  'nl': ['Een poging waard', 'geen fout gevonden', 'Alles is er'],
  'pl': ['Warto spróbować', 'nie znaleziono usterki', 'Wszystko jest'],
  'pt-BR': ['Vale a pena tentar', 'nenhuma falha encontrada', 'Está tudo aqui'],
  'ru': ['Стоит попробовать', 'неполадок не найдено', 'Всё на месте'],
  'sr': ['Вреди пробати', 'није нађена грешка', 'Све је ту'],
  'tr': ['Denemeye değer', 'sorun bulunmadı', 'Her şey tamam'],
  'uk': ['Варто спробувати', 'несправностей не знайдено', 'Усе є'],
};
it('no language praises a program that we never started', async () => {
  for (const lang of languages) {
    const words = lang === 'en' ? en : (await import(`../../src/setup/words/${lang}.ts`) as { default: Record<Key, string> }).default;
    for (const [key, line] of Object.entries(words)) for (const word of PRAISE[lang]!) for (const part of line.split(/[.\u0964] */)) expect(part.toLocaleLowerCase(lang).startsWith(word.toLocaleLowerCase(lang)), `${lang} ${key}`).toBe(false);
    // What our tests gave, and then that this program was not in them.
    expect(words.wYearsOk.split(/[.\u0964]/).filter((part) => part.trim()), lang).toHaveLength(2);
  }
  expect(en.wYearsOk).toMatch(/wrong century.*not tested/);
  for (const point of ['years', 'key']) expect(RULES.find((r) => r.point === point && r.when === 'no')!.mark, point).toBe('said');
});
