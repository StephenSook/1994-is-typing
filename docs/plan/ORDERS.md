# The order of the words, tried in every way

`CONTRACT.md` says what a client does with a late word: it can take Saved away, but it can never give it. `packages/contract/test/orders.ts` plays these rules as a small model, and `orders.test.ts` tries every order that fits into the sizes below. It runs with every check of the repo.

## What has to hold

| | Promise |
|---|---|
| (a) | Saved is on the screen only when the newest word that arrived says saved. Newest means the time in the database, which the program knows and the client does not |
| (b) | When nothing disturbs any more, one picture and one read are enough, and the screen shows the truth. So nothing waits for ever |
| (c) | No receipt of older rights is on the screen after a picture, an answer or a message about the entry came under newer ones |
| (d) | The client opens at most one new line for each rise of the rights that it learns. So it never goes round in a circle |

## What was tried

Each run has one `add_job`, one to three `read_job`, one rise of the rights, one message that gets lost and one that nobody can read, and it begins with a line whose first picture is still on its way. An answer to a read can be `null`. Measured on Jan 1, 2027 on a MacBook Pro with an M5 Pro, one worker.

| This run | Versions | Orders | Different situations | Seconds |
|---|---:|---:|---:|---:|
| two reads, and one more picture, which may leave the entry out | 3 | 467,449,110,800 | 600,831 | 1.3 |
| the same, and the client says nothing good between a loss and the next picture | 3 | 467,449,110,800 | 536,007 | 1.2 |
| the same, and the client learns of a newer book from an answer too, also from a late one | 3 | 467,449,110,800 | 587,038 | 1.3 |
| two reads, and one more new line | 3 | 279,697,716,620 | 755,097 | 1.6 |
| two reads, and one message or picture in which only the entry cannot be read | 3 | 15,536,737,580 | 164,982 | 0.3 |
| two reads, and a restore brings the entry back, and it is taken back once more | 5 | 5,402,650,215,340 | 581,576 | 1.2 |
| the same with one read and one more picture | 5 | 561,027,482,120 | 501,759 | 0.9 |
| two reads, and waiting, typing, checking, saved, undone | 5 | 656,927,377,960 | 395,235 | 0.8 |
| three reads | 3 | 446,398,850,560 | 264,387 | 0.5 |
| two reads, and the client never heard of any rights | 3 | 5,247,757,060 | 101,541 | 0.2 |
| one read, one add of somebody else and one more picture | 3 | 48,015,691,576 | 509,315 | 0.9 |
| one read, one add of somebody else and one more new line | 3 | 28,238,656,708 | 592,465 | 1.1 |

Three versions are waiting, saved and undone. The program looks at each different situation once and counts the ways that lead through it. It does not play each order by itself. The promise (d) has a small run of its own, with three rises of the rights and 1,624 situations.

## Each rule is needed

The test also takes the rules away, one at a time, and the program has to find an order that goes wrong. The name of each case says which rule is missing. The whole text of Dec 31 is red on (a) and (b), and the one of Jan 1 on (a).

| Without it | Broken |
|---|---|
| a word about the entry makes the answers on their way late (until Dec 31 only a picture did) | (a) |
| a frame that nobody could read counts for every entry | (a) |
| a late answer takes Saved away | (a) |
| the client keeps the version of a late answer | (a) |
| a late answer with something new is a word like every other | (a) |
| higher rights count in a late answer too | (c) |
| a message from an older line is a late word. When it counts like every other: | (c) |
| the same. When it is ignored: | (a) |
| a line that still waits for its first picture is left alone | (d) |
| an entry that a picture leaves out stays Saved only when no undo and no restore came since the last picture | (a) |
| the same, only when the rights are the same | (c) |

## What this does not cover

- It is a model of the rules, and not the code of a client. The shared stories in `packages/contract/stories/` tie the three clients to it.
- One entry and one client. Nothing about two phones or two entries.
- The database in it is honest: one version has one content, and a job never disappears. Two contents under one version are in the stories.
- All of these sizes are small. More pictures, lines or reads at the same time were not tried.
- One kind of entry: an add. The message of an undo or a restore is in it, and only says that the book is newer.
- No clock: how long a client waits before it tries again, and when it gives a line up, is not in it. A picture with older rights on a new line cannot come from this database, so the growing wait after one was not tried either.
- What a person reads for a state that is not Saved is checked only at the end of an order.
