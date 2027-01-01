# The order of the words, tried in every way

`CONTRACT.md` says that only an answer to `read_job` proves. `packages/contract/test/orders.ts` plays these rules as a small model of one client, one line and one database, and `orders.test.ts` tries every order that fits into the sizes below.

## What has to hold

| | Promise |
|---|---|
| (a) | Saved or Undone never stands on the screen against a word that arrived, also not with its time, and not when two receipts of one version came |
| (b) | When nothing disturbs any more, the client comes to the truth by itself. Nobody helps it, and no situation comes back without an end |
| (c) | No value stands on the screen that newer rights hide, that the session before gave, or whose right nobody confirmed in time |
| (e) | Saved and Undone come only from an answer to `read_job`, and nothing disturbed the entry since that question went out |
| (w) | Saved or Undone without a time never stands there when the client may have missed a word, or when there is no line |

The world in the program knows the true moment of each word, and the client does not. What has to hold is decided by what the world knows, and never by what the client believes. The letter (d) belonged to an older text and is not used any more.

## What was tried

Each run has one `add_job`, a line whose first picture is still on its way, and an entry that is waiting, then saved, then taken back, if the name does not say something else. The client asks whenever the rules say so. These 25 run with every check of the repo, in about 7 seconds with one worker.

| This run | Orders | Different situations |
|---|---:|---:|
| one save, and its undo | 2,053,823 | 1,120 |
| the undo stands on the screen too, and somebody takes it back | 397,720,051,353,898 | 56,046 |
| the undo comes back, and its target is undone again | 33,902,090,925,701 | 90,132 |
| a restore that touches no entry | 17,484,138,003 | 17,316 |
| a restore with two entries | 38,223,792,003,368 | 38,622 |
| the same, with one question at a time for the whole client | 22,538,016,094 | 12,718 |
| two saved restores on the screen, a line breaks, and a word is lost | 203,975,176,975,185,080 | 39,166 |
| every state on the way | 19,566,085,546 | 8,653 |
| one more question and picture | 32,531,813,246 | 39,903 |
| nobody can read a frame, and a word is lost | 683,577,942,374 | 53,367 |
| a line breaks, a word is lost, and the rights change | 12,455,667,574,444,789 | 242,046 |
| an answer never comes, or after its time, and one more picture | 917,658,850,258,488 | 513,174 |
| the client hears of the undo from an answer, one more question and picture | 376,150,778,074 | 75,569 |
| a restore with two entries and an undo without a target | 413,111,564,058 | 11,010 |
| an undo without a target, heard from an answer, and a line breaks | 13,345,814,193 | 13,161 |
| two receipts under one version, one that nobody can read, and one more picture | 4,582,941,498 | 58,785 |
| another phone made the job of the same draft, and one more picture | 5,282,517,100 | 26,734 |
| the rights change twice, and one more question | 7,131,508,861,313,562 | 152,047 |
| the session ends, somebody signs in again, a line breaks, and the rights change | 6,842,577,883,853,457 | 118,687 |
| the session ends with the entry of somebody else on the screen | 163,432,083,575,887,164 | 159,254 |
| a 409 not_saved, a line breaks, and a word is lost | 30,758,182,979,129 | 68,727 |
| 30 seconds without a confirmation, a line breaks, and one more question | 285,873,666,508 | 28,886 |
| two lines break, and two words are lost | 209,578,145,328,520,556 | 151,044 |
| the practice copy: a line breaks, and a restored undo | 14,550,985 | 3,580 |
| the practice copy: a restore that touches no entry | 56,589 | 691 |

These 12 larger ones are run by hand and not with the checks: `BIG_ORDERS=1 pnpm exec vitest run --maxWorkers=1 test/orders.test.ts` in `packages/contract`. Together all of them need about a minute. The last time was Jan 1, 2027, and every promise held.

| This run | Orders | Different situations |
|---|---:|---:|
| two entries, a restore, and a line breaks | 609,394,612,028,829,587,685 | 704,421 |
| two entries, a restore, and a word is lost | 224,049,531,022,820,017,230 | 1,223,229 |
| two entries, a restore, and the rights change | 385,506,114,984,925,728,336,575 | 1,206,392 |
| the undo on the screen comes back, and a line breaks | 6,370,475,012,505,637,202,292 | 626,359 |
| the undo comes back and goes again, and a word is lost | 175,300,784,264,876,813 | 1,876,754 |
| the undo comes back and goes again, and a line breaks | 27,762,083,297,057,898 | 620,224 |
| a shared draft, a line breaks, a word is lost, and the rights change | 548,475,237,971,119,721 | 644,692 |
| two receipts, the rights change twice, and one more question | 22,951,018,404,152,289 | 522,941 |
| two entries, a restore heard from an answer, and one more picture | 12,842,820,585,920,726,924 | 2,296,005 |
| the session ends, an answer after its time, 30 seconds, and a line breaks | 4,181,204,429,175,028 | 166,165 |
| an answer after its time, a lost word, and a frame that nobody can read | 1,462,317,806,453,938 | 279,711 |
| three losses | 96,054,333,441,937 | 71,465 |

The program looks at each different situation once and counts the ways that lead through it. It does not play each order by itself. The messages of one undo or one restore go out in every order, and a picture can stand in the place of the last ones.

**What did not fit:** two entries together with a lost word, a line that breaks and a change of the rights. The program ran out of room for the situations and gave no answer. Two of the three at a time did not run with two entries either, only each one alone.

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
| other rights take every value away | (c) |
| a 401 or a 410 ends the session, and its answers are thrown away | (a), (c) |
| one question for each entry at a time, or else two late answers never come to an end | (b) |
| a question has a time limit | (b) |
| an answer after the limit is late | (e) |
| a picture that the client asked for has a time limit | (b) |
| without a line Saved stands only with its time, also a new one | (w) |
| values are hidden when nobody confirms the right | (c) |

## What this does not cover

- It is a model of the rules, and not the code of a client. The shared stories in `packages/contract/stories/` tie the three clients to it.
- **No clock.** A time limit can end at any moment in the model. So the 2, 8, 25 and 30 seconds, the growing waits, "Try again" and the 3 questions at a time in a longer list are not in it. The stories play them.
- The bound of 30 seconds in "How long the shop's values may stand" is calculated and not tested.
- At most two entries of one client, or one entry with the undo or the restores about it. Of a second phone there is only its job for a shared draft.
- The database in it is honest: a job never disappears, and only the runs with two receipts have two contents under one version. Two states under one version are only in the stories.
- All of these sizes are small. Not every pair of disturbances stands in one run, and hardly any three.
- One kind of entry: an add. An undo and a restore are in it for what they do to others.
- That an answer of the door confirms the right, and that a 403, a 408, a 429 or a 5xx gives no answer, is not in it as a step of its own. For the model the first is a confirmation and the others are an answer that never comes.
- That an entry which nobody sees is asked about later is not in it. The model asks at once.
