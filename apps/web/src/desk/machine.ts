import type { Now } from '../app/now';
import { sure } from '../phone/page';
import { machineSays } from '../phone/says';
import type { MachineState } from './types';

/** Without a word for this long the picture may be old. While it types a word comes with every letter. */
const QUIET = { busy: 4000, resting: 30000 };

export function machineOf({ cut, link, page, phone, sees, askedAt }: Now): MachineState {
  const said = page && machineSays(page, phone);
  if (cut === 'stopped' || said === 'power_cut') return 'off';
  if (cut === 'starting' || said === 'machine_starting') return 'starting';
  // The last picture stays while a new one is on its way. Who may not see it knows from the machine's own words that it is there.
  if (page && (sees ? page.screen : !said && link === 'open')) return 'on';
  if (page?.power === 'on' && askedAt === undefined && (link === 'open' || link === 'opening')) return 'checking';
  return link === 'opening' || link === 'open' || link === 'resting' ? 'starting' : 'none';
}

/** Milliseconds without a word, when that is long enough to matter. On a line that is dead or waits for its picture each second does: what stands there is the past. */
export function silence({ page, phone }: Now, seconds: number | undefined): number | undefined {
  if (!page?.screen || seconds === undefined) return undefined;
  const local = phone.mode === 'practice'; // A computer in this browser cannot lose its connection.
  const busy = [...page.jobs.values()].some((j) => j.state === 'typing' || j.state === 'checking');
  const quiet = seconds * 1000;
  return !local && quiet > (!sure(page) ? 0 : busy ? QUIET.busy : QUIET.resting) ? quiet : undefined;
}
