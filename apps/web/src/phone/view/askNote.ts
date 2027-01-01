// The questions above Save that only come after the person opened a record or took up old words. Both need the later parts, so these do too.
import type { PhoneModel } from '../../app/usePhone';
import type { Said } from '../../words/use';
import type { Noted } from './Note';

export function askNote({ ask, form, draft, openAgain, doubt, saveTwice }: PhoneModel, t: Said['t']): Noted | undefined {
  if (doubt) return { kind: 'warn', title: t('twiceAsk'), more: draft.row ? undefined : t('twiceHint'), act: { label: t('buttonTwice'), run: saveTwice } };
  // Under this number there is a record, and nothing proves that it is the same one. So it is read again before anything is saved.
  if (draft.row && draft.newer) return { kind: 'warn', title: t('conflict'), more: t('conflictHint'), act: { label: t('buttonReload'), run: openAgain } };
  // Both wrote in the same box. What the book has now stands here, and what the person wrote stays in the box.
  if (draft.row && draft.clash) return { kind: 'warn', title: t('conflict'), more: form.fields.filter((f) => draft.clash!.includes(f.key)).map((f) => `${f.label}: ${draft.row!.values[f.key] || '-'}`).join(', ') };
  return ask.same ? { kind: 'plain', title: t('noChange') } : undefined;
}
