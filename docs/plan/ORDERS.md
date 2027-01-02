# The order of the words, tried in every way

`CONTRACT.md` says that only an answer to `read_job` proves. `packages/contract/test/orders.ts` plays these rules as a small model of one client, one line and one database, and `orders.test.ts` tries every order that fits into the sizes below.

## What has to hold

| | Promise |
|---|---|
| (a) | Saved or Undone never stands on the screen against a word that arrived, also not with its time, and not when two receipts of one version came |
| (b) | When nothing disturbs any more, the client comes to the truth by itself. Nobody helps it, and no situation comes back without an end |
| (c) | No value stands on the screen that newer rights hide, that the session before gave, or whose right nobody confirmed in time |
| (e) | Saved and Undone come only from an answer to `read_job`, and nothing disturbed the entry since that question went out |
| (w) | Saved or Undone without a time never stands there when the client may have missed a word, when there is no line, or before its first picture |

The world in the program knows the true moment of each word, and the client does not. What has to hold is decided by what the world knows, and never by what the client believes. The letter (d) belonged to an older text and is not used any more.

## What was tried

Each run has one `add_job`, a line whose first picture is still on its way, and an entry that is waiting, then saved, then taken back, if the name does not say something else. The client asks whenever the rules say so. These 27 run with every check of the repo.

| This run | Orders | Different situations |
|---|---:|---:|
| one save, and its undo | 2,336,352 | 1,308 |
| the undo stands on the screen too, and somebody takes it back | 445,077,757,019,583 | 61,008 |
| the undo comes back, and its target is undone again | 37,934,153,172,858 | 100,224 |
| a restore that touches no entry | 18,057,026,637 | 23,673 |
| a restore with two entries | 41,408,752,029,994 | 43,106 |
| the same, with one question at a time for the whole client | 23,453,302,836 | 14,402 |
| two saved restores on the screen, a line breaks, and a word is lost | 7,105,210,563,359,950 | 70,944 |
| every state on the way | 21,987,256,511 | 9,943 |
| one more question and picture | 36,280,921,617 | 48,761 |
| nobody can read a frame, and a word is lost | 700,332,167,771 | 80,153 |
| a line breaks, a word is lost, and the rights change | 5,286,009,207,995,432 | 383,442 |
| an answer never comes, or after its time, and one more picture | 1,063,271,060,677,168 | 754,953 |
| the client hears of the undo from an answer, one more question and picture | 413,468,901,182 | 101,380 |
| a restore with two entries and an undo without a target | 443,502,625,626 | 12,652 |
| an undo without a target, heard from an answer, and a line breaks | 9,762,971,580 | 18,125 |
| two receipts under one version, one that nobody can read, and one more picture | 5,890,429,949 | 81,433 |
| another phone made the job of the same draft, and one more picture | 5,538,696,402 | 35,086 |
| the rights change twice, and one more question | 3,288,894,233,319,660 | 223,455 |
| the session ends, somebody signs in again, a line breaks, and the rights change | 1,627,656,480,348,365 | 176,091 |
| the session ends with the entry of somebody else on the screen | 101,441,075,511,754,785 | 191,543 |
| a 409 not_saved, a line breaks, and a word is lost | 21,088,012,122,854 | 108,447 |
| 30 seconds without a confirmation, a line breaks, and one more question | 569,769,586,896 | 44,387 |
| two lines break, and two words are lost | 77,024,780,445,660,378 | 245,936 |
| two receipts under one version, and two more questions | 4,223,728,651 | 21,674 |
| the app is closed and opened, and a word is lost | 434,495,730,961 | 38,623 |
| the practice copy: a line breaks, and a restored undo | 14,550,985 | 3,658 |
| the practice copy: a restore that touches no entry | 56,589 | 723 |

These 12 larger ones are run by hand and not with the checks: `BIG_ORDERS=1 pnpm exec vitest run --maxWorkers=1 test/orders.test.ts` in `packages/contract`. Together all of them need about a minute. The last time was Jan 1, 2027, and every promise held.

| This run | Orders | Different situations |
|---|---:|---:|
| two entries, a restore, and a line breaks | 42,957,151,172,867,435,527 | 1,080,583 |
| two entries, a restore, and a word is lost | 230,621,294,254,421,224,467 | 2,043,361 |
| two entries, a restore, and the rights change | 28,897,748,651,363,778,996,895 | 2,170,978 |
| the undo on the screen comes back, and a line breaks | 436,104,213,618,874,774,375 | 905,636 |
| the undo comes back and goes again, and a word is lost | 187,195,740,995,642,567 | 2,826,106 |
| the undo comes back and goes again, and a line breaks | 20,053,020,708,627,830 | 799,162 |
| a shared draft, a line breaks, a word is lost, and the rights change | 170,726,212,544,867,288 | 987,771 |
| two receipts, the rights change twice, and one more question | 15,807,466,660,453,236 | 930,720 |
| two entries, a restore heard from an answer, and one more picture | 14,384,747,098,632,319,306 | 3,557,184 |
| the session ends, an answer after its time, 30 seconds, and a line breaks | 3,749,124,123,408,439 | 243,491 |
| an answer after its time, a lost word, and a frame that nobody can read | 1,526,797,730,634,729 | 428,089 |
| three losses | 91,870,327,055,012 | 111,946 |

The program looks at each different situation once and counts the ways that lead through it. It does not play each order by itself. The messages of one undo or one restore go out in every order, and a picture can stand in the place of the last ones.

**What did not fit:** two entries together with a lost word, a line that breaks and a change of the rights. The program ran out of room for the situations and gave no answer. Two of the three at a time did not run with two entries either, only each one alone.

## The second model, with clocks

`packages/contract/test/clocks.ts` is a smaller client with every time of `clocks.json`, one or two entries, and a shop that says 403 or 503, falls silent, or changes the rights. Its time goes on in steps of 5 seconds. After each step it also asks: if nothing disturbs from here on, does the client come to the truth, and do the values come back? These 13 run with every check.

| This run | Different situations |
|---|---:|
| 35 seconds go by | 90,141 |
| the line falls silent, and 30 seconds go by | 9,124 |
| the shop says 503 twice, and a line breaks | 14,232 |
| the app is closed and opened, and a line breaks | 15,065 |
| a 403, and a line breaks | 27,269 |
| a 403, other rights, and a list of records | 45,616 |
| the same with no entry on the screen | 9,178 |
| an entry that nobody sees for a while, a line breaks, and a word is lost | 10,381 |
| two entries, a restore, and a line breaks | 33,579 |
| no line comes any more, and two entries are waiting | 1,915 |
| the answer to add_job never comes, and a line breaks | 36,818 |
| the rights change after a save, and 35 seconds | 130,135 |
| one entry is not in the shop, and a line breaks | 2,399 |

These 5 are run by hand, like the large ones above. The last time was Jan 1, 2027, and every promise held.

| This run | Different situations |
|---|---:|
| a 403, a line breaks, and 15 seconds | 285,901 |
| the rights change, and 35 seconds | 281,414 |
| the line falls silent, another one breaks, and 30 seconds | 162,771 |
| no line comes any more, two entries, and 30 seconds | 78,734 |
| one entry is not in the shop, the rights change without a line, and 40 seconds, in steps of 10 | 363,876 |

Ten minutes, second by second, in one way only:

- **A quiet open line asks the database nothing.** With answers to `here` after up to 5 seconds no `read_job` goes out at all. At 6 to 10 seconds one goes out.
- **Without a line** the values stay while every answer takes up to 15 seconds. At 16 seconds they are hidden in between, for 72 of 600 seconds. With a question only after 25 seconds an answer of 6 seconds was too slow already.

How long a sleeping database really needs to wake is not measured yet.

## Each rule is needed

The test also takes the rules away, one at a time, and the program has to find an order that goes wrong.

| Without it | Broken |
|---|---|
| the answer to `add_job` does not prove. Only a draft that another phone shares shows this one | (a) |
| a word of the line does not prove | (e) |
| a higher version disturbs | (e) |
| a gap and a lost line disturb every entry | (a) |
| a picture disturbs every entry | (w) |
| a saved undo disturbs its target | (a) |
| a saved undo without a readable target disturbs every entry | (a) |
| a saved restore disturbs every entry | (a) |
| an undo that comes back counts again | (a) |
| an undo or a restore counts only once for each version, or else two restores never come to an end | (b) |
| a 409 `not_saved` takes Saved away | (a) |
| receipts are compared, also the late one | (a) |
| two receipts stay a doubt until a higher version, also after a good answer | (a) |
| a picture that leaves out an entry at "could not tell" is a reason to ask | (b) |
| other rights take every value away | (c) |
| a 401 or a 410 ends the session, and its answers are thrown away | (a), (c) |
| one question for each entry at a time, or else two late answers never come to an end | (b) |
| a question has a time limit | (b) |
| an answer after the limit is late | (e) |
| a picture that the client asked for has a time limit | (b) |
| without a line Saved stands only with its time, also a new one | (w) |
| values are hidden when nobody confirms the right | (c) |
| after a 403 only a later question or a later line confirms the right | (c) |
| the first picture of a later line is enough for that, or else a shop without entries stays dark | (b) |
| a list of records from before other rights or a 403 is thrown away | (c) |
| what an entry needs is remembered while nobody sees it | (b) |
| without a line the client asks about what is waiting | (b) |
| `add_job` has a time limit | (b) |
| the right is asked about with an entry that need not wait | (b) |
| and with one that the shop has | (b) |
| a `null` does not confirm the right | (c) |
| a silent line is given up | (w) |

**Two changes of the rules that no run shows.** Plain Saved that stays while a picture brings higher rights breaks nothing here, because every picture takes it anyway. And if a second picture took "Saved at 10:32" away, nothing would be wrong either. The rules leave it there, because that is shorter.

**What the second model does not guard.** These changes of its client break nothing in the 13 runs. All but the last one have a story.

- The line stays after a 403. What it says confirms nothing all the same.
- A picture, or a higher `rightsVersion`, takes "Saved at 10:32" away.
- The values stay over a restart.
- An answer that itself brings other rights proves, or one that comes after its time.
- The heard versions of undos and restores are forgotten at a restart. Then an old restore takes "Saved at 10:32" away once more, and the next answer brings it back.

## What this does not cover

- It is a model of the rules, and not the code of a client. The shared stories in `packages/contract/stories/` tie the three clients to it.
- **The clocks are coarse.** In the first model a time limit can end at any moment. The second one goes in steps of 5 seconds. "Try again" and the 3 questions at a time in a longer list are only in the stories.
- "At most 30 seconds after a right was lost" holds in the second model. With a real server it is not tested.
- At most two entries of one client, or one entry with the undo or the restores about it. Of a second phone there is only its job for a shared draft.
- The database in it is honest: a job never disappears, and only the runs with two receipts have two contents under one version. Two states or two reasons under one version are only in the stories.
- All of these sizes are small. Not every pair of disturbances stands in one run, and hardly any three.
- One kind of entry: an add. An undo and a restore are in it for what they do to others.
- A preview of an undo, a notice, the lock screen, a phone that sleeps, and another person who signs in. The second model has lists of records, and a preview follows the same rule.
- A line that nobody notices to be dead: for up to 25 seconds plain Saved can stand there although something came after it.
- A request that is slower than the answer "no such job": when somebody writes the same customer again under a new number after that answer, and the old request arrives after all, the shop has two records.
- Two tabs of one browser: when the work goes from one tab to the other, a write that the old tab had already begun can still land after the first one of the new tab.
- No document says when the server really sends a 403. Somebody who was removed gets a 410.
- **The website and `Retry-After`.** Rule 10 wants the longer of the two waits. Inside one question the library to the database waits as long as the header says, and asks up to four times (`test/phone/backend.test.ts`). The header of the last answer is not read yet, so the next question waits only its own growing time, up to 30 seconds. It can be read in our own fetch (`src/phone/backend.ts`, `database()`). Two limits stay then: a question is given up after 25 seconds while the library still waits, and a browser sees the header only when the database allows it with `Access-Control-Expose-Headers`, which nobody has checked.
- **The form and other rights.** Rule 14 wants the form fetched again too. The website has the form of the sample shop inside it and gets none from the server yet, so nothing is fetched. This has to come with the first form from the server.
