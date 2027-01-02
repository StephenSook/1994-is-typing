import { cutOff, practising } from '../app/now';
import type { Said } from '../words/use';
import type { DeskState } from './types';

/** So many seconds without the shop, and the page stops hoping alone. */
const LONG = 20;
/** One whole try to open the line takes 8 seconds. After that and a little more, a computer that says nothing is not coming soon. */
const QUIET = 12;
/** Since when the page hopes in vain, if it does. */
export const vainFrom = ({ link, lostAt, quietFrom }: DeskState['now']) => (link === 'opening' ? quietFrom : lostAt);
/** No old computer in the cloud is free for this visitor now, or for a while. Then the page offers the copy in this browser. */
export const offersPractice = ({ link }: DeskState['now'], inVain = 0) =>
  link === 'off' || link === 'busy' || link === 'closed' || (link === 'lost' && inVain >= LONG) || (link === 'opening' && inVain >= QUIET);

/** Why there is nothing on the glass, when there is no old computer to show. Nothing after a no of the shop: no sentence fits there, and the glass is dark. */
export function whyNone({ now }: Pick<DeskState, 'now'>, t: Said['t']): string | undefined {
  switch (now.link) {
    case 'busy': return t('full');
    case 'closed': return t('off');
    case 'lost': return cutOff(now) ? t('lostLine') : undefined;
    case 'opening': return t('noAnswer');
    case 'ended': return t('droppedHint');
    case 'old': return t('old_app');
    default: return t('notConnected');
  }
}

/** There was something to see, and nobody can say at the moment that this person may still see it. */
export const unseen = ({ valuesShown, gone, mine }: DeskState['now']) => !valuesShown && (gone > 0 || mine.some((e) => e.taken));
/** What a window says that shows nothing. "There is nothing" only when the shop said so, or when nothing was there before. */
export const whyEmpty = ({ now }: Pick<DeskState, 'now'>, nothing: 'lineEmpty' | 'filesEmpty' | 'proofEmpty' | 'proofHidden', t: Said['t']): string =>
  (!unseen(now) ? t(nothing) : now.refused ? t('noDetails') : now.link === 'open' || now.link === 'opening' || now.link === 'resting' ? t('refreshing') : whyNone({ now }, t) ?? '');

/** One plain sentence on what the old computer does now. */
export function whatNow(state: DeskState, t: Said['t']): string {
  const { now, form, machine, boxKey } = state;
  if (now.cut === 'failed') return t('cutFailed');
  if (machine === 'none') return whyNone(state, t) ?? '';
  if (machine === 'off') return t('power_cut');
  if (machine === 'starting') return t(practising(now) ? 'practiceStarting' : 'machine_starting');
  if (machine === 'checking' || (now.page!.needSnapshot && !practising(now))) return t('refreshing');
  const { keyboard, jobs, paused } = now.page!;
  if (keyboard?.holder === 'person') return t(keyboard.mine ? 'keyboardMine' : 'keyboard_taken');
  // The copy in the browser stands still in the middle of an entry too.
  if (paused && practising(now)) return t('line_paused');
  const field = form.fields.find((f) => f.key === boxKey);
  if (field) return t('typingBox', { label: field.oldLabel });
  const all = [...jobs.values()];
  const busy = all.find((j) => j.state === 'typing' || j.state === 'checking');
  if (busy) return t(busy.state === 'typing' && busy.kind !== 'restore' ? 'typing' : 'checking');
  if (paused) return t('line_paused');
  const waiting = all.filter((j) => j.state === 'waiting').length;
  return waiting ? t('queue', { count: waiting }) : t('nothing');
}
