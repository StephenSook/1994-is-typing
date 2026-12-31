# Machine places

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

## Machine places (our limit is 8 GB)

| | 0.5 GB machines (16) | 1 GB machines (8) |
|---|---|---|
| Guests | 8 | 3 |
| Learn wall | 4 | 2 |
| Real shops | 2 | 1 |
| Film and tests | 1 | 1 |
| Kept free for a hand-over | 1 | 1 |

When guests are full, the next one gets the practice copy. The wall gives way first. Count reserved, starting and overlapping machines, not only running ones. A hand-over uses the free place, then a wall place; if neither is free, no new guest starts until one is. Test a hand-over with every place taken. A request to raise 8 GB to 64 GB is already with AWS: do not send it again. Lambda calls at once (10 on our account) are a separate limit: measure it, and ask only if no request is open.

## What the AWS test taught us (2b)

The numbers are in [`docs/spikes/2b.md`](../spikes/2b.md).

1. **"Idle" means no traffic through the machine's own address.** A machine that types with no page open looks idle to AWS and can be put to sleep in the middle of a job. So the idle time is 15 minutes, far longer than any job. While the line is not empty and no page is there, `/wake` runs again every 10 minutes.
2. A machine that sleeps in the middle of a job is not a lost machine. After the wake it goes on in the same box. Its fence is still good if nobody took over.
3. The emulator starts again in the `run` hook, with `TZ` set to the shop's zone. The image needs `tzdata`.
4. The `resume` hook sets the old clock, before any key is typed.
5. On `suspend` and `terminate` the machine sends its last event and closes every socket itself.
6. Always set the maximum age. AWS gives about 10 seconds between the `terminate` hook and the end. No new job starts in the last 5 minutes.
7. Ids and random numbers are made in the `run` hook, never in the image. All machines start from the same picture.
8. AWS commands take the full ARN, not the name.
