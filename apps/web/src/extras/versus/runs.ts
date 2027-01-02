// The runs of a whole series, kept in this browser until the file is saved. Every run that was begun stays in it.
import type { Run } from './run';

const NAME = '1994:by-hand';
export type Runs = ReturnType<typeof openRuns>;
export function openRuns(store: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  const all = (): Run[] => { try { return JSON.parse(store.getItem(NAME) ?? '[]') as Run[]; } catch { return []; } };
  return {
    all,
    put(run: Run) {
      const runs = all();
      const at = runs.findIndex((r) => r.id === run.id);
      if (at < 0) runs.push(run); else runs[at] = run;
      store.setItem(NAME, JSON.stringify(runs));
    },
  };
}
