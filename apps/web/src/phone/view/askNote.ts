// The questions above Save that only come after the person opened a record or took up old words. Both need the later parts, so these do too.
import type { PhoneModel } from '../../app/usePhone';
import type { Said } from '../../words/use';
import { shownAs } from '../../app/dates';
import type { Noted } from './Note';

export function askNote({ ask, form, draft, now, openAgain, missed, readAgain, moveHere, doubt, saveTwice, reader }: PhoneModel, t: Said['t']): Noted | undefined {
  if (doubt) return { kind: 'warn', title: t('twiceAsk'), more: draft.row ? undefined : t('twiceHint'), act: { label: t('buttonTwice'), run: saveTwice, what: `twice ${draft.kin}` } };
  // The shop has something else in this record now. So the person looks at that before anything is saved.
  if (draft.newer) return { kind: 'warn', title: t('conflict'), more: t('conflictHint'), act: { label: t('buttonReload'), run: openAgain } };
  // Only the words of the person are here. The record is being read, or the shop has none under this number any more.
  if (draft.bare) return draft.at === now.page?.headRev ? { kind: 'warn', title: t('findNone'), act: { label: t('buttonAnother'), run: moveHere } } : missed ? { kind: 'warn', title: t('didNotWork'), act: { label: t('buttonRetry'), run: readAgain } } : { kind: 'plain', title: t('moment') };
  if (draft.clash) return { kind: 'warn', title: t('conflict'), both: form.fields.filter((f) => draft.clash!.includes(f.key)).map(({ key, label, box }) => ({ key, label, theirs: shownAs({ values: draft.row!.values, orders: box.date && { [key]: box.date.order } }, key, reader), mine: draft.values[key] })) };
  return ask.same ? { kind: 'plain', title: t('noChange') } : undefined;
}
