import type { JobState } from '@1994/contract';
import type { LineJob } from '../../desk/types';

const WORDS: Record<JobState, string> = {
  waiting: 'Waiting', typing: 'Being typed', checking: 'Checking the file', saved: 'Saved', refused: 'Refused', conflict: 'Someone changed it',
  unsure: 'Look at the screen', set_aside: 'Set aside', undone: 'Undone', dropped: 'Not typed in',
};
const place = (job: LineJob) => (job.state !== 'waiting' ? WORDS[job.state] : job.queuePosition === 0 ? 'Next' : `${job.queuePosition} ahead`);

/** Entries in the order they will be typed. Other people's entries never show a name. */
export function LineWindow({ jobs }: { jobs: readonly LineJob[] }) {
  const live = jobs.filter((j) => j.state === 'typing' || j.state === 'checking' || j.state === 'waiting');
  const done = jobs.filter((j) => !live.includes(j)).slice(0, 4 - Math.min(live.length, 3));
  if (!jobs.length) return <p className="win-empty">Nobody is waiting. Fill in the form and be first.</p>;
  return (
    <ol className="slips-list">
      {[...live, ...done].map((job) => (
        <li key={job.id} data-state={job.state} data-mine={job.mine || undefined}>
          <span>{job.mine ? job.name ?? 'Yours' : 'Another entry'}</span><span>{place(job)}</span>
        </li>
      ))}
    </ol>
  );
}
