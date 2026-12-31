import type { Said } from '../words/use';
import type { DeskState } from './types';

/** Why there is nothing on the glass, when there is no old computer to show. */
export function whyNone({ now }: Pick<DeskState, 'now'>, t: Said['t']): string {
  switch (now.link) {
    case 'busy': return t('full');
    case 'closed': return t('off');
    case 'lost': return t('lostLine');
    case 'ended': return t('droppedHint');
    case 'old': return t('old_app');
    default: return t('notConnected');
  }
}

/** One plain sentence on what the old computer does now. */
export function whatNow(state: DeskState, t: Said['t']): string {
  const { now, form, machine, boxKey } = state;
  if (now.cut === 'failed') return t('cutFailed');
  if (machine === 'none') return whyNone(state, t);
  if (machine === 'off') return t('power_cut');
  if (machine === 'starting') return t('machine_starting');
  const { keyboard, jobs, paused } = now.page!;
  if (keyboard?.holder === 'person') return t(keyboard.mine ? 'keyboardMine' : 'keyboard_taken');
  const field = form.fields.find((f) => f.key === boxKey);
  if (field) return t('typingBox', { label: field.oldLabel });
  const all = [...jobs.values()];
  const busy = all.find((j) => j.state === 'typing' || j.state === 'checking');
  if (busy) return t(busy.state === 'typing' ? 'typing' : 'checking');
  if (paused) return t('line_paused');
  const waiting = all.filter((j) => j.state === 'waiting').length;
  return waiting ? t('queue', { count: waiting }) : t('nothing');
}
