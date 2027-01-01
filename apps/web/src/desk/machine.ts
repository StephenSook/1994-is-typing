import type { Now } from '../app/now';
import type { MachineState } from './types';

export { silence } from './silence';

export function machineOf({ cut, link, page, sees }: Now): MachineState {
  const power = page?.power;
  if (cut === 'stopped' || power === 'stopped') return 'off';
  if (cut === 'starting' || power === 'starting') return 'starting';
  if (sees ? page?.screen : link === 'open' && power === 'on' && !page?.needSnapshot) return 'on';
  return link === 'opening' || link === 'open' || link === 'resting' ? 'starting' : 'none';
}
