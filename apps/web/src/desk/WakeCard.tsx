import type { MachineNow } from './types';

const WORDS = { asked: 'Asked for the computer', power: 'Power is on', program: 'The program is on the screen' } as const;

/** One square for each second that has really gone by. It has no end mark, because nobody knows the end. */
export function WakeCard({ startingFor = 0, steps }: Pick<MachineNow, 'startingFor' | 'steps'>) {
  const seconds = Math.floor(startingFor / 1000);
  return (
    <div className="wake">
      <h3>Starting the old computer</h3>
      <p style={{ margin: 0 }}>{seconds === 1 ? '1 second' : `${seconds} seconds`} so far. <span className="wake-joke">It has never been in a hurry.</span></p>
      <div className="wake-seconds" aria-hidden="true">{Array.from({ length: Math.min(seconds, 60) }, (_, i) => <i key={i} />)}</div>
      <ul>{steps.map((s) => <li key={s.key} data-done={s.done || undefined}>{WORDS[s.key]}{!s.done && <span className="sr-only"> (not yet)</span>}</li>)}</ul>
    </div>
  );
}
