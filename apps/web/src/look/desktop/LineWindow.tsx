import type { JobInSnapshot } from '@1994/contract';
import { practising, provenBy, savedBy, type Now } from '../../app/now';
import type { DeskState } from '../../desk/types';
import type { Said } from '../../words/use';
import { useWords } from '../../words/use';

const LIVE = new Set(['typing', 'checking', 'waiting']);
const place = (job: JobInSnapshot, mine: boolean, t: Said['t'], year: number | undefined) => {
  // A person at the keyboard and a copy that goes back run in the same line, but there the driver types nothing.
  if (job.state === 'typing' && job.kind === 'desk') return t(mine ? 'keyboardMine' : 'keyboard_taken');
  if (job.state === 'typing' && job.kind === 'restore') return t('checking');
  if (job.state === 'typing') return year ? t('typingYear', { year }) : t('typing');
  if (job.state !== 'waiting') return t(job.state);
  return job.queuePosition ? t('queue', { count: job.queuePosition }) : t('nextUp');
};

/** The same word as on the phone: Saved only over a receipt that agrees. */
const wordOf = (job: JobInSnapshot, now: Now): JobInSnapshot['state'] | 'saved_in_browser' | 'read_back' | 'refreshing' => {
  if (job.state !== 'saved') return job.state;
  if (!savedBy(now, job)) return provenBy(now, job) !== 'unsure' ? 'refreshing' : now.mine.some((m) => m.id === job.id && m.proven !== undefined) ? 'saved' : 'unsure';
  if (practising(now)) return now.stored?.has(job.id) ? 'saved_in_browser' : 'checking';
  return now.phone.mode === 'old_pc' ? 'read_back' : 'saved';
};

/** Entries in the order they will be typed. Other people's entries never show a name. */
export function LineWindow({ state: { now, program } }: { state: DeskState }) {
  const { t } = useWords();
  const jobs = [...(now.page?.jobs.values() ?? [])];
  const order = (j: JobInSnapshot) => (j.state === 'waiting' ? 1 + (j.queuePosition ?? 0) : 0);
  const live = jobs.filter((j) => LIVE.has(j.state)).sort((a, b) => order(a) - order(b));
  const done = jobs.filter((j) => !LIVE.has(j.state)).reverse().slice(0, 4 - Math.min(live.length, 3));
  if (!jobs.length) return <p className="win-empty">{t('lineEmpty')}</p>;
  return (
    <ol className="slips-list">
      {[...live, ...done].map((job) => {
        const mine = now.mine.find((m) => m.id === job.id);
        const word = wordOf(job, now);
        const name = mine && Object.values(mine.values).find(Boolean);
        return (
          <li key={job.id} data-state={word} data-mine={mine ? true : undefined}>
            <bdi>{mine ? name ?? t('yours') : t('another')}</bdi><span>{job.state === 'saved' ? t(word) : place(job, !!mine, t, program.yearProof.trim() ? program.year ?? undefined : undefined)}</span>
          </li>
        );
      })}
    </ol>
  );
}
