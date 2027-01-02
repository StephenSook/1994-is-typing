// The questions above Save that only come after the person opened a record or took up old words. Both need the later parts, so these do too.
import type { PhoneModel } from '../../app/usePhone';
import type { Said } from '../../words/use';
import { shownAs } from '../../app/dates';
import { whyNone } from '../../desk/whatNow';
import { lineNote, type Noted } from './Note';

export function askNote(model: PhoneModel, t: Said['t']): Noted | undefined {
  const { ask, form, draft, checks, now, openAgain, missed, missedFor, readAgain, moveHere, doubt, saveTwice, reader } = model;
  // What the shop has now comes before this question: until that is read and seen, a yes sends nothing.
  if (doubt && !draft.newer && !draft.bare && !draft.gone) return { kind: 'warn', title: t('twiceAsk'), more: draft.row ? undefined : t('twiceHint'), act: { label: t('buttonTwice'), run: saveTwice, what: `twice ${draft.kin}` } };
  // It has none under this number any more. First of all, because nothing else here can be done then, and it is so without a line too.
  if (draft.gone) return { kind: 'warn', title: t('recordGone'), act: { label: t('buttonAnother'), run: moveHere } };
  // The shop has something else in this record now. So the person looks at that before anything is saved.
  if (draft.newer) return { kind: 'warn', title: t('conflict'), more: t('conflictHint'), act: { label: t('buttonReload'), run: openAgain } };
  // Only the words of the person are here. The record is being read, or nobody can read it now.
  if (draft.bare) return now.phone.offline || ['closed', 'ended', 'old'].includes(now.link) ? lineNote(model, t) : now.link !== 'open' ? { kind: 'plain', title: whyNone(model, t) ?? t('noDetails') } : missed ? { kind: 'warn', title: t(missedFor ?? 'didNotWork'), act: { label: t('buttonRetry'), run: readAgain } } : { kind: 'plain', title: t('moment') };
  // The person took what the shop has, so there are no two values any more.
  const same = ask.same && !Object.keys(checks).length;
  if (draft.clash && !same) return { kind: 'warn', title: t('conflict'), both: form.fields.filter((f) => draft.clash!.includes(f.key)).map(({ key, label, box }) => ({ key, label, theirs: shownAs({ values: draft.row!.values, orders: box.date && { [key]: box.date.order } }, key, reader), mine: draft.values[key] })) };
  return same ? { kind: 'plain', title: t('noChange') } : undefined;
}
