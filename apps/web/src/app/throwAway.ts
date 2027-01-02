// Takes one entry out of this browser for good. Loaded only when somebody wants that, or when its words were kept again.
import { eraseRows } from '../phone/outbox';
import type { Mine, Session } from '../session';
import { sameWords } from './twice';

/**
 * The line to its shop first, then the list. So when a step fails, the entry is still in the list, and nothing of it is kept that nobody sees.
 * `next`: nobody tapped on Delete, its words were kept again in this one. With any other words it stays, until the person deletes it.
 */
export async function throwAway(session: Session, id: string, next?: Mine): Promise<void> {
  const old = session.mine().find((e) => e.id === id);
  if (next && !(old && sameWords(old, next))) return;
  const shopId = old?.shopId;
  if (shopId && session.outboxes().includes(shopId)) await eraseRows(shopId, (row) => row === id);
  if (!session.drop(id)) throw Error('This browser did not let go of the entry');
}
