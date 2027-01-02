// A test waits here for what the copy says, and not for a clock. How busy the computer is changes nothing. Only the time limit of the test itself is left.
import type { JobState } from '@1994/contract';

const GOES_ON: (JobState | undefined)[] = [undefined, 'waiting', 'typing', 'checking'];

/** `state` says where an entry stands. Call `heard` after each message of the copy. */
export function waits(state: (id: string) => JobState | undefined) {
  const looks = new Set<() => void>();
  /** Ends when `there` is true. When the entry ends before that, it fails at once and says how. */
  const until = (id: string, what: string, there: () => boolean) => new Promise<void>((done, fail) => {
    const look = () => {
      const now = state(id);
      if (there()) done();
      else if (GOES_ON.includes(now)) return;
      else fail(new Error(`the test waits for "${what}", but the entry ended as "${now}"`));
      looks.delete(look);
    };
    looks.add(look);
    look();
  });
  return {
    until,
    ends: (id: string, want: JobState) => until(id, want, () => state(id) === want),
    heard: () => { for (const look of [...looks]) look(); },
  };
}
