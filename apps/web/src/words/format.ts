import { en, type Key, type Words } from './en';
import { isDraft, type Pack } from './catalog';
import { direction, isolate } from './direction';

type Slot<T> = T extends `${string}{${infer Name}}${infer Rest}` ? Name | Slot<Rest> : never;
type Names<K extends Key> = typeof en[K] extends string ? Slot<typeof en[K]> : 'count';
type Values<K extends Key> = { [P in Names<K>]: P extends 'label' | 'title' | 'letter' | 'program' | 'pattern' | 'file' | 'date' | 'time' ? string : number };
export type Translate = <K extends Key>(key: K, ...args: Names<K> extends never ? [] : [Values<K>]) => string;

export function format(pack: Pack) {
  const { lang, words } = pack;
  const dir = direction(lang);
  const draft = isDraft(pack);
  const number = new Intl.NumberFormat(lang).format;
  const year = new Intl.NumberFormat(lang, { useGrouping: false }).format;
  const rules = new Intl.PluralRules(lang);
  const list = new Intl.ListFormat(lang);

  function t(key: Key, values: Record<string, string | number> = {}) {
    const value = words[key];
    const source = (en as Partial<Words>)[key];
    const count = Number(values.count);
    const line = typeof value === 'string' ? value : value?.[rules.select(count)];
    const fallback = typeof source === 'object' ? count === 1 ? source.one : source.other : source;
    const text = (line || fallback || '').replace(/\{(\w+)\}/g, (slot, name: string) => {
      const part = values[name];
      if (typeof part === 'number') return name === 'year' ? year(part) : number(part);
      return part === undefined ? slot : isolate(part);
    });
    if (draft && line && (key === 'saved' || key === 'refused' || key === 'unsure')) {
      return text + ' (' + isolate(fallback!) + ')';
    }
    return text;
  }

  return {
    lang, dir, draft, draftLabel: draft ? t('draft') : undefined, number, t: t as Translate,
    list: (values: string[]) => list.format(values.map(isolate)),
    date: (when: Date, options?: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang, options).format(when),
    apply(root = document.documentElement) {
      root.lang = lang;
      root.dir = dir;
    },
  };
}
