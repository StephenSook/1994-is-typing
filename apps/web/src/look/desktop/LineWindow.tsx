import type { JobInSnapshot } from '@1994/contract';
import { statusOf } from '../../app/usePhone';
import type { DeskState } from '../../desk/types';
import { useSeen } from '../../desk/useSeen';
import { whyEmpty } from '../../desk/whatNow';
import { useWords } from '../../words/use';

const LIVE = new Set(['typing', 'checking', 'waiting']);
/** Entries in the order they will be typed. Other people's entries never show a name. */
export function LineWindow({ state: { now, program, act } }: { state: DeskState }) {
  const words = useWords();
  const { t } = words;
  const jobs = [...(now.page?.jobs.values() ?? [])];
  const order = (j: JobInSnapshot) => (j.state === 'waiting' ? 1 + (j.queuePosition ?? 0) : 0);
  const live = jobs.filter((j) => LIVE.has(j.state)).sort((a, b) => order(a) - order(b));
  const done = jobs.filter((j) => !LIVE.has(j.state)).reverse().slice(0, 4 - Math.min(live.length, 3));
  useSeen(act, 'line', [...live, ...done].map((job) => job.id));
  if (!jobs.length) return <p className="win-empty">{whyEmpty({ now }, 'lineEmpty', t)}</p>;
  return (
    <ol className="slips-list">
      {[...live, ...done].map((job) => {
        const mine = now.mine.find((m) => m.id === job.id);
        const { key, title } = statusOf(now, job.id, words, program);
        const name = mine && Object.values(mine.values).find(Boolean);
        return (
          <li key={job.id} data-state={key} data-mine={mine ? true : undefined}>
            <bdi>{mine ? name ?? t('yours') : t('another')}</bdi>{job.state === 'waiting' && <small>{job.queuePosition ? t('queue', { count: job.queuePosition }) : t('nextUp')}</small>}<span>{title}</span>
          </li>
        );
      })}
    </ol>
  );
}
