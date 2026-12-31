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
