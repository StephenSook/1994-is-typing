// What the page says about the things that this tab asked. The title is what was asked, and only the state says how far it is.
import type { Form } from '@1994/contract';
import { jobOf, type Now } from '../../app/now';
import type { Said } from '../../words/use';
import { inFile, nameOf, stateOf, type Ask, type When } from './asked';
import type { Key, Say } from './words';

export interface Told { id: string; title: string; name?: string; state: string; /** Nobody could tell, so the person can ask once more. */ again: boolean }
interface Words { t: Said['t']; say: Say }
export const WHENS: Record<When, Key> = { now: 'now', typing: 'whileTyping', after_save_key: 'afterSave', before_copy: 'beforeCopy' };

/** An undo or a copy to put back. */
export function wishSaid(ask: Ask, now: Now, form: Form, { t, say }: Words): Told {
  const { id, q } = ask;
  const state = stateOf(ask, now);
  const job = jobOf(now, id);
  const undo = q.kind === 'undo';
  return {
    id, again: state === 'unknown',
    title: t(undo ? 'buttonUndo' : 'buttonRestore'), name: undo ? nameOf(now, form, q.jobId) : say('copy', { n: Number(q.target) }),
    state: state === 'proven' ? t(undo ? 'undo' : 'restore') : state === 'unknown' ? t('unsure') : state !== 'refused' ? t('moment') : job ? t(job.state) : say('refused'),
  };
}

/** The newest cut: the one entry of its question, as it is now. Nothing before the power stopped, except a moment that is waited for. */
export function cutSaid(now: Now, form: Form, { t, say }: Words): Told | undefined {
  const ask = now.asks?.findLast((a) => a.q.kind === 'cut');
  if (!ask) return undefined;
  const { id, row, q: { jobId, target } } = ask;
  const state = stateOf(ask, now);
  const all = { id, title: t('buttonPower'), again: false };
  if (state === 'unknown') return { ...all, state: t('unsure'), again: now.link !== 'ended' };
  if (state !== 'proven') return state === 'accepted' && target !== 'now' ? { ...all, state: say('armed', { when: say(WHENS[target as When]) }) } : undefined;
  if (jobId === undefined) return { ...all, state: say('noEntry') };
  const name = nameOf(now, form, jobId);
  if (!now.page || now.page.needSnapshot) return { ...all, name, state: t(now.link === 'ended' ? 'unsure' : 'refreshing') };
  const job = jobOf(now, jobId);
  if (job?.state === 'saved' && inFile(now, form, jobId, row)) return { ...all, name, state: say('inFile') };
  if (!job || job.state === 'saved') return { ...all, name, state: t('unsure'), again: true };
  return { ...all, name, state: t(job.state) };
}
