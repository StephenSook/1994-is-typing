import { machineOf } from '../../desk/machine';
import { isEmpty } from '../../app/entry';
import type { PhoneModel } from '../../app/usePhone';
import type { Said } from '../../words/use';
import { NoSignal } from './NoSignal';
import { reloadPage, type useLater } from './useLater';

type Kind = 'offline' | 'warn' | 'plain';
/** `both` = what the shop has in a box, and what the person wrote there. `what` = the question that the button answers, when something is typed after it. */
export interface Noted { kind: Kind; title: string; more?: string; both?: { key: string; label: string; theirs?: string; mine?: string }[]; act?: { label: string; run: () => void; what?: string }; /** Something that did not work, next to what the person has to do here. */ also?: string }

/** The one line above Save. Two facts are never mixed: this phone, and the old computer. */
export function noteFor(model: PhoneModel, t: Said['t']): Noted | undefined {
  const { now, trouble, draft, forgotten, elsewhere, moveHere, wordsAgain, later } = model;
  const { link, phone, waiting } = now;
  // What keeps Save from taking the words always stands first. An error of something else never hides it, and is not lost either.
  const asks: Noted | undefined = elsewhere ? { kind: 'warn', title: t('wordsElsewhere'), act: { label: t('buttonNewShop'), run: moveHere } } : later.parts?.askNote(model, t);
  const also = trouble && t(trouble);
  if (asks) return also && also !== asks.title ? { ...asks, also } : asks;
  if (also) return { kind: 'warn', title: also };
  if (forgotten && isEmpty(draft)) return { kind: 'plain', title: t('forgotten') };
  // The page speaks English because the words of this person did not come.
  if (wordsAgain) return { kind: 'warn', title: t('didNotWork'), act: { label: t('buttonRetry'), run: () => void wordsAgain().catch(() => reloadPage(model.nothingWritten)) } };
  if (waiting > 0 && (phone.offline || link !== 'open')) return { kind: 'offline', title: t('waiting_on_phone', { count: waiting }), more: t('ifLost') };
  // Who cut it sees the room go dark. Somebody who listens to the page has to hear it.
  if (!phone.offline && machineOf(now) === 'off') return { kind: 'plain', title: t('power_cut') };
  return lineNote(model, t);
}
/** What this phone and its line say when nothing else is to be said. */
export function lineNote({ now: { phone, link }, old, form, draft, again }: PhoneModel, t: Said['t']): Noted | undefined {
  if (phone.offline) return { kind: 'offline', title: t('offline'), more: t('offlineHint') };
  switch (link) {
    // The old computer's own glass says why it is not there. The phone says what a person can do.
    case 'off': case 'busy': case 'lost': case 'opening': return { kind: 'plain', title: t('writeNow') };
    case 'closed': return { kind: 'plain', title: t('off'), act: { label: t('buttonRetry'), run: again } };
    case 'ended': return { kind: 'plain', title: t('droppedHint'), act: { label: t('buttonReload'), run: again } };
    case 'old': return { kind: 'plain', title: t('old_app'), act: isEmpty(draft) ? { label: t('buttonReload'), run: () => location.reload() } : undefined };
    default: return form.fields.some((f) => f.box.letters === 'capitals' && draft.values[f.key]) ? { kind: 'plain', title: t('capitals', { program: old }) } : undefined;
  }
}

export function Note({ note, t, later }: { note?: Noted; t: Said['t']; later: ReturnType<typeof useLater>['parts'] }) {
  const { act } = note ?? {};
  return (
    <div className="ph-note" data-kind={note?.kind}>
      {note?.kind === 'offline' && <NoSignal size={18} />}
      {note && (
        <p>
          {note.title}
          {note.more && <span>{note.more}</span>}
          {note.both?.map(({ key, label, theirs, mine }) => (
            <span key={key} className="both"><strong>{label}</strong><span>{t('found')}<bdi>{theirs || '-'}</bdi></span><span>{t('yours')}<bdi>{mine || '-'}</bdi></span></span>
          ))}
          {note.also && <span>{note.also}</span>}
        </p>
      )}
      {act && (act.what ? later && <later.Careful what={act.what} className="ph-quiet" onAnswer={act.run}>{act.label}</later.Careful> : <button type="button" className="ph-quiet" onClick={act.run}>{act.label}</button>)}
    </div>
  );
}
