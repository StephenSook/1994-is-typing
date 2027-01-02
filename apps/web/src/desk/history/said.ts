// What the page says about the things that this tab asked. The title is what was asked, and only the state says how far it is.
import type { Form } from '@1994/contract';
import { jobOf, savedBy, type Now } from '../../app/now';
import { resultOf, type Result } from '../../phone/says';
import type { Said } from '../../words/use';
import { inFile, nameOf, stateOf, type Ask, type When } from './asked';
import type { Key, Say } from './words';

export interface Told { id: string; title: string; name?: string; state: string; /** Nobody could tell, so the person can ask once more. */ again: boolean }
interface Words { t: Said['t']; say: Say }
export const WHENS: Record<When, Key> = { now: 'now', typing: 'whileTyping', after_save_key: 'afterSave', before_copy: 'beforeCopy' };

const WAYS = { undo: 'buttonUndo', restore: 'buttonRestore' } as const;

/** Words for an entry that the shop wrote into its file. */
type Written = 'saved' | 'saved_at' | 'practice' | 'saved_in_browser' | 'read_back';
const WRITTEN: ReadonlySet<Result> = new Set<Written>(['saved', 'saved_at', 'practice', 'saved_in_browser', 'read_back']);
const written = (word: Result): word is Written => WRITTEN.has(word);

/** An undo or a copy to put back. */
export function wishSaid(ask: Ask, now: Now, form: Form, { t, say }: Words): Told {
  const { id, q } = ask;
  const state = stateOf(ask, now);
  const job = jobOf(now, id);
  const undo = q.kind === 'undo';
  return {
    id, again: state === 'unknown',
    title: t(WAYS[undo ? 'undo' : 'restore']), name: undo ? nameOf(now, form, q.jobId) : say('copy', { n: Number(q.target) }),
    state: state === 'proven' ? t(undo ? 'undo' : 'restore') : state === 'unknown' ? t('unsure') : state !== 'refused' ? t('moment') : job ? t(job.state) : say('refused'),
  };
}

/** How far the entry of a cut is now, whether the power stopped or the question came to an end before. */
export function became(now: Now, form: Form, jobId: string, { t, say }: Words, row?: Ask['row']): Pick<Told, 'name' | 'state' | 'again'> {
  const job = jobOf(now, jobId);
  const way = job?.kind === 'undo' || job?.kind === 'restore' ? job.kind : undefined;
  const name = way ? t(WAYS[way]) : nameOf(now, form, jobId);
  if (!now.page || now.page.needSnapshot) return { again: false, name, state: t('refreshing') };
  const word = job && resultOf(job, now.page, { ...now.phone, stored: now.stored });
  if (!word || word === 'unsure') return { again: true, name, state: t('unsure') };
  // Its receipt is here. An undo that was itself taken back says so like an entry.
  if (way && job!.state === 'saved' && savedBy(now, job)) return { again: false, name, state: t(way) };
  if (!written(word)) return { again: false, name, state: t(word === 'undone_at' ? 'undone' : word) };
  // It was saved, and that says nothing about the file of now.
  return inFile(now, form, jobId, row) ? { again: false, name, state: say('inFile') } : { again: true, name, state: t('unsure') };
}

/** The newest cut: the one entry of its question, as it is now. Nothing before the power stopped, except a moment that is waited for. */
export function cutSaid(now: Now, form: Form, { t, say }: Words): Told | undefined {
  const ask = now.asks?.findLast((a) => a.q.kind === 'cut');
  if (!ask) return undefined;
  const { id, row, q: { jobId, target } } = ask;
  const state = stateOf(ask, now);
  const all = { id, title: t('buttonPower'), again: false };
  if (state === 'unknown') return { ...all, state: t('unsure'), again: !!ask.cutId };
  if (state !== 'proven') return state === 'accepted' && target !== 'now' ? { ...all, state: say('armed', { when: say(WHENS[target as When]) }) } : undefined;
  if (jobId === undefined) return { ...all, state: say('noEntry') };
  return { ...all, ...became(now, form, jobId, { t, say }, row) };
}
