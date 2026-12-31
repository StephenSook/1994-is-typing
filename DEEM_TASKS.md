# DEEM: tasks

> Pulled from `PLAN.md`. If this file and `PLAN.md` disagree, `PLAN.md` wins.
> Status lives in `PLAN.md` only. To take a row, set it to 🟡 there, put the time in Notes, commit only `PLAN.md`, and push. On a phone, open `PLAN.md` on github.com and tap the pencil.

**Codes:** 7a is a row. H1 is a step only a person can do. C5 is a shared contract, D4 a decision, Q1 an open question.

**Lane:** Backend. The database, the line, the save rules, the driver, the machine on AWS and the Lambdas. You own `migrations/`, `tests/sql/`, `docs/design/`, `crates/driver/`, `crates/runner/`, `machine/`, `functions/`, `bench/plug/` and `docs/regions.md`.

**Your job in one line:** One tap on a phone becomes exactly one record in the old program's file. Never lost, never doubled, and never called saved before it is.

**This file is newer than the PDF you read.** The PDF is still right about the idea. For names, tables and tests, use the files here.

**Start with:**

1. **H1**: accept the GitHub invite.
2. **0.2**: clone, then `make check`. Write your name in the Notes of that row and push it.
3. **0.3**: read [`docs/plan/DATABASE.md`](docs/plan/DATABASE.md) and [`packages/contract/src/index.ts`](packages/contract/src/index.ts). Write what you'd change under Q1, or "read, OK". Do this before your first migration. After that it's version 1 and changes cost more.
4. **5**: write the six small tables in `docs/design/` first. Job states and who may move them. Permissions. Events. Machine states. What a restore changes. Places. It takes an hour and it saves you days.
5. **6**: the driver needs nothing from AWS. It starts on the recorded screens in `packages/contract/recorded/`, so work on it whenever 5 is waiting for something.
6. **H4**: build and test in your own AWS account, with two-step sign-in on. Push the code here, and we deploy it to the public site from the project account. Never put an account number or a key in the repo.

You don't wait for our short tests to begin. You wait for them to finish: 2e (access rules) and 2f (save rules) before you call 5 done, 2a and 2b before you start 7a.

## Your days

These are the latest dates. Earlier is better.

| When | What | Why it matters |
|---|---|---|
| Thu Dec 31 | H1, H5, 0.2, 0.3, Q1 to Q3. Start 5: the six tables, then the first migration. Start 6 on recorded screens | Everyone builds on the contract, so your changes have to come first |
| Fri Jan 1 | 5: tables, row rules, `open_guest_shop`, `add_job`, `claim_next`. 8a: the checker on two saved files | A real machine has to store one copy today, and your checker reads it |
| Sat Jan 2 | 5: `start_checking`, `publish`, `give_up`, `report_failure`. 6 finished on the first real map. 7a and 8a joined. Read our results for 2b, 2c, 2e and 2f | **Gate A** |
| **Sun Jan 3** | 7a and 8a pass their live tests together | **The first whole save on the live address.** This is the day that matters most |
| Mon Jan 4 | Recovery: a dead machine, a lost reply, `machine_lost`, the hourly sweep | A second phone has to find the record |
| Tue Jan 5 | Your half of 11a: the clash of two edits, the keyboard lease, the restore path. 8b | Guests have to be kept apart before strangers come |
| Wed Jan 6 | 7b, 8b under load. Your half of 11b | **Gate B**, ten real people |
| Thu Jan 7 to Fri Jan 8 | 13 (110 cuts), 17 (undo and history), your half of 16 | The two claims people will doubt most |
| Sat Jan 9 to Sun Jan 10 | M6, W6, your half of 18 | |
| Mon Jan 11 | H3. Read every backend claim in the README and the article against your own code | You know what's true there |
| Tue Jan 12 | Stay near your phone from 7 PM | We publish |
| To Sat Feb 13 | The second alarm is yours (Q3) | People look at it for weeks after |

## Your rows

The full steps and every test name are in [`docs/plan/TASKS.md`](docs/plan/TASKS.md), under the same number.

| # | Task | Latest | Done when |
|---|---|---|---|
| 0.3 | Read the contract and the database doc | Thu Dec 31 | "read, OK", or your questions under Q1 |
| 5 | Tables, access rules, the line, the save rules | Sat Jan 2 | Every test named under Task 5 passes, and each migration goes down as well as up |
| 6 | The driver | Sat Jan 2 | Wrong box stops before typing. A read-back that doesn't match never saves. A key the screen calls delete, post or close day is never pressed |
| 7a | The machine: start, load, save, recover | Sun Jan 3 | One customer goes in live, N rows become N+1, the program's hash is the same, and a second process finds the row in the stored file |
| 8a | Checker, Gatekeeper, wake, cut, hourly sweep | Sun Jan 3 | A real stored book with the wrong customer in it is refused. Two callers get one machine |
| 11a | Your half: edits that clash, keyboard lease, desk job, restore path, `record` events | Tue Jan 5 | `two_people_one_keyboard`, `late_key_refused`, `desk_change_reaches_open_phone` |
| 7b | The machine: a restart at the keyboard, and the 7 hour change-over | Wed Jan 6 | `swap_at_age_limit_loses_nothing`, with the limit set to 5 minutes |
| 8b | Limits, cleaning, full house | Wed Jan 6 | `ten_visitors_one_address`. A planted guest is gone from every place within 24 hours |
| 11b | Your half: hidden fields, 50 jobs, shared drafts | Wed Jan 6 | `ten_phones_fifty_jobs`, `staff_cannot_read_hidden_value` |
| 13 | Pull the plug | Fri Jan 8 | At least 110 confirmed cuts over 11 points: 0 lost, 0 doubled, 0 surprise rows. The real count is published |
| 17 | History, undo and its preview | Fri Jan 8 | Five adds, undo the 2nd, four remain, the program opens each, nothing else differs |
| 16 | Your half: members, uploads in a locked machine, download zip | Sun Jan 10 | `rented_program_upload_stops`. The zip runs with no part of ours |
| 18 | Your half of the extras | Sun Jan 10 | One test each |
| M6 | Lock-screen sender | Sun Jan 10 | `saved_after_undone_is_ignored`, `same_message_twice`, `lost_message_is_repaired_on_open` |
| W6 | Machines near the shop: Sao Paulo, Frankfurt, Mumbai | Sun Jan 10 | One real checked save in each. A region with no save isn't named |

## What we hand you

| From us | What you get | When |
|---|---|---|
| 1 | The contract in TypeScript and Rust, and one recorded example of every message | Thu Dec 31 |
| 2a | How to read the screen and type from outside, with the exact memory addresses | Fri Jan 1 |
| 2f | The save rules as a TLA+ model, with the three designs that lose a sale | Fri Jan 1 |
| 3, W1 | `crates/screen`, `crates/text`, `crates/dbf`, `crates/fixed`: your driver, runner and checker all call these | Sat Jan 2 |
| 4 | The first real map (`FormMap`) and a clean sample book | Sat Jan 2 |
| 2b | A machine image that starts on AWS, with times | Sat Jan 2 |

## Rules for your lane

1. Only `publish` can move the head or set `saved`. Nothing else, not even for a test.
2. The machine is never believed. Row changes come from the checker's own row in `checks`.
3. Every pointer to a revision carries its shop. A record in another shop gets the same answer as a record that doesn't exist.
4. A new migration for every change. Never edit one that ran. Each has a tested down file.
5. Never turn off a row rule or open a table to get past an error. A refused read looks like an empty list, so test with two real users.
6. Secrets stay in AWS and in your own keychain. Never in a file, a chat, a commit or a log.
7. The machine never polls the database. The free one sleeps after 5 quiet minutes, and polling would use up its month.
8. Ask before anything new that costs money. The whole build has $25.
9. Never weaken a test to make it pass. Write down what failed and say so.
10. A dead machine can't report its own death. Something else has to notice.
