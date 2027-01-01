// The words of the extras in the reader's language. They come with the sheet, not with the first page.
import { isolate, type Language } from '../words';
import { en, type Key } from './words/en';

export type { Key } from './words/en';
export interface ExtraWords { lang: Language; t(key: Key, values?: Record<string, string | number>): string; /** "12 minutes", "3 hours" */ age(ms: number): string; time(at: number, zone?: string): string; day(at: number, zone?: string): string; /** "Eastern Time" */ zone(zone: string): string; seconds(ms: number): string }

const loaders = import.meta.glob<{ default: Record<Key, string> }>(['./words/*.ts', '!./words/en.ts']);

export function say(lang: Language, words: Record<Key, string>): ExtraWords {
  const number = new Intl.NumberFormat(lang).format;
  const unit = (name: 'minute' | 'hour' | 'day') => new Intl.NumberFormat(lang, { style: 'unit', unit: name, unitDisplay: 'long' }).format;
  const [minutes, hours, days] = [unit('minute'), unit('hour'), unit('day')];
  const seconds = new Intl.NumberFormat(lang, { style: 'unit', unit: 'second', unitDisplay: 'short', maximumFractionDigits: 1 });
  return {
    lang,
    t: (key, values = {}) => words[key].replace(/\{(\w+)\}/g, (slot, name: string) => {
      const value = values[name];
      return value === undefined ? slot : typeof value === 'number' ? number(value) : isolate(value);
    }),
    age(ms) {
      const all = Math.max(0, Math.floor(ms / 60000));
      return all < 60 ? minutes(all) : all < 2880 ? [hours(Math.floor(all / 60)), all % 60 ? minutes(all % 60) : ''].filter(Boolean).join(' ') : days(Math.floor(all / 1440));
    },
    time: (at, timeZone) => new Intl.DateTimeFormat(lang, { timeStyle: 'short', timeZone }).format(at),
    day: (at, timeZone) => new Intl.DateTimeFormat(lang, { dateStyle: 'long', timeZone }).format(at),
    zone: (timeZone) => new Intl.DateTimeFormat(lang, { timeZone, timeZoneName: 'longGeneric' }).formatToParts(0).find((p) => p.type === 'timeZoneName')?.value ?? timeZone,
    seconds: (ms) => seconds.format(ms / 1000),
  };
}

export async function loadExtraWords(lang: Language): Promise<ExtraWords> {
  const load = loaders[`./words/${lang}.ts`];
  return load ? say(lang, (await load()).default) : say('en', en);
}
