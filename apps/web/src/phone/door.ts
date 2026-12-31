import type { DoorAnswer } from '@1994/contract';
import type { Phone } from './says';

/** What the door's answer means for the words on the page. */
export function fromDoor(answer: DoorAnswer): Phone {
  switch (answer.source) {
    case 'practice': return { mode: 'practice' };
    case 'old_pc': return { mode: 'old_pc' };
    case 'starting': return { mode: 'cloud', machine: 'starting', databaseAsleep: answer.waitingFor === 'database' };
    default: return { mode: 'cloud', machine: answer.source };
  }
}
