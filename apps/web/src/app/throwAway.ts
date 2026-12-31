// Takes one entry out of this browser for good. Loaded only when somebody wants that, or when its words were kept again.
import { eraseRows } from '../phone/outbox';
import type { Session } from '../session';

/**
 * The line to its shop first, then the list. So when a step fails, the entry is still in the list, and nothing of it is kept that nobody sees.
 */
export async function throwAway(session: Session, id: string): Promise<void> {
  const shopId = session.mine().find((e) => e.id === id)?.shopId;
  if (shopId && session.outboxes().includes(shopId)) await eraseRows(shopId, (row) => row === id);
  if (!session.drop(id)) throw Error('This browser did not let go of the entry');
}
