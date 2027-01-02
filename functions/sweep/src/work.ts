import { oneMachine, type Helpers } from '@1994/lambda/shop';

export interface Report { found: number; looked: number; started: number; noRoom: number; failed: number }

/** The most that the database gives at once, the oldest first. */
const MOST = 200;
/** So many at the same time. Each start is one call to AWS, and the machines share 8 GB. */
const TOGETHER = 4;

/** Rings for each shop where a job waits and nobody comes. It goes through the same reservation as the door, so it never starts a second machine. */
export async function sweep(tools: Helpers): Promise<Report> {
  const shops = (await tools.call('open_work', { caller_key: await tools.key(), most: MOST })) as { shopId: string }[];
  const report: Report = { found: shops.length, looked: 0, started: 0, noRoom: 0, failed: 0 };
  const line = shops.values();
  await Promise.all(Array.from({ length: TOGETHER }, async () => {
    for (const { shopId } of line) {
      try {
        const machine = await oneMachine(shopId, tools);
        if (machine.state === 'ready') {
          // Also when it said "ready" already: it may have missed the bell.
          await tools.machines.look(machine);
          report.looked++;
        } else if (machine.state === 'full') report.noRoom++;
        else report.started++;
      } catch {
        // One shop that fails does not keep the others waiting. The next hour tries again.
        report.failed++;
      }
    }
  }));
  return report;
}
