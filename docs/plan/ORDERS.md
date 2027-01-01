# The order of the words, tried in every way

`CONTRACT.md` says what a client does with a late word: it can take Saved away, but it can never give it. `packages/contract/test/orders.ts` plays these rules as a small model, and `orders.test.ts` tries every order that fits into the sizes below. It runs with every check of the repo.

## What has to hold

| | Promise |
|---|---|
| (a) | Saved is on the screen only when the newest word that arrived says saved, and no other receipt came for it. Newest means the time in the database, which the program knows and the client does not |
| (b) | When nothing disturbs any more, the client comes to the truth by itself. It decides when it asks, and nobody helps it. No situation comes back without an end |
| (c) | No value stands on the screen that newer rights hide, or that belongs to another version than the state beside it. That is looked at for every state and not only for Saved |
| (d) | The client opens at most one new line for each rise of the rights that it learns. A jump over several numbers is one rise |
| (e) | Each change to Saved is given by a word, and that word is not late at that moment. This is the promise that `CONTRACT.md` really makes. (a) alone lets a wrong reason through when the database happens to agree |

What is late for (e) is decided by the program from what has happened, and never by what the client believes.

## What was tried

Each run has one `add_job`, a line whose first picture is still on its way, and an entry that is waiting, then saved, then taken back, if the name does not say something else. The client sends a `read_job` whenever it needs to know. "More" in the table means that it also asks once more at any moment. Measured on Jan 1, 2027 on a MacBook Pro with an M5 Pro, one worker.

| This run has on top of that | Orders | Different situations | Seconds |
|---|---:|---:|---:|
| two more questions, one more picture | 180,727,115,017 | 36,431 | 0.1 |
| one more question, a lost word, a rise of the rights | 131,334,871,620,829 | 129,418 | 0.3 |
| a line that breaks, a lost word, a rise of the rights | 234,815,624,654,399 | 137,194 | 0.3 |
| one more question, a line that breaks, rights that rise twice or jump | 52,774,509,694,151,489 | 313,447 | 0.8 |
| a frame that nobody can read, a lost word, one more picture | 28,838,557,050,906 | 141,570 | 0.4 |
| one more question and picture, a receipt that nobody can read, a rise of the rights | 233,611,819,433,655 | 271,834 | 0.8 |
| one more question and picture, an answer that never comes, an answer after its time | 20,999,173,717,149,400 | 691,909 | 2.4 |
| a restore with two entries, one more question and picture | 189,157,541,505 | 59,242 | 0.1 |
| a restore that takes the entry back, one that brings it back, one that takes it back again, and the client hears of one from an answer | 17,938,014,732,072,850 | 569,508 | 1.4 |
| a restore, two adds of somebody else, one more picture | 5,101,457,294,261 | 350,077 | 0.7 |
| the client hears of the undo from an answer, one more question and picture | 267,866,767,553 | 42,882 | 0.1 |
| a restore that does not touch the entry, one more question and picture, a lost word | 10,571,169,324,072 | 158,229 | 0.5 |
| the entry is taken back, brought back and taken back again, one more question | 198,665,373,518,826 | 67,537 | 0.2 |
| waiting, typing, checking, saved, undone, one more question, a rise of the rights | 141,748,442,062,899 | 61,767 | 0.1 |
| a client that never heard of any rights, one more question, a lost word, a rise of the rights | 176,020,186,577,238 | 178,876 | 0.6 |
| an answer with a second receipt under the same version, one more question and picture | 53,968,285,538 | 57,920 | 0.1 |

The program looks at each different situation once and counts the ways that lead through it. It does not play each order by itself. The messages of one undo or one restore go out in every order, and a picture can stand in the place of the last ones. The promise (d) has a small run of its own, with three rises of the rights and 1,206 situations.

Larger sizes were run once by hand on the same day and do not run with the checks. The largest had one more question, one more picture, a lost word, a frame that nobody could read, an answer after its time and a rise of the rights: 32,871,597,608,605,037,535,757 orders in 15,064,334 situations, 74 seconds, and every promise held.

## What the program found in the text before

With the rules of commit `8a6935b2` it finds each of these by itself, and a test keeps them:

| The order | Broken |
|---|---|
| an undo names its target, and the target still says Saved | (a) |
| a restore sends the message of a neighbour first, and a picture leaves the entry out | (a) |
| a gap, and then an answer from before it gives Saved | (e) |
| two late answers that hold nothing new keep each other late for ever. It needs both: two questions at a time, and a late answer without news that counts | (b) |
| a word after a gap gives Saved | (e) |
| a late answer brings another receipt under the same version | (a) |

And these, which no review had named: a saved restore says nothing about the entries (a); the client hears of an undo from an answer, and then an older message of the line says saved (a); and newer rights let the client forget the book of that undo (a).

## Each rule is needed

The test also takes the rules away, one at a time, and the program has to find an order that goes wrong. The name of each case says which rule is missing.

| Without it | Broken |
|---|---|
| a word about the entry makes the answers on their way late (until Dec 31 only a picture did) | (e) |
| a frame that nobody could read counts for every entry | (a) |
| a gap counts for every entry | (e) |
| a line that ended counts for every entry | (e) |
| a message after a gap is a late word | (e) |
| a saved undo is a word about its target | (a) |
| a saved restore is a word about every entry | (a) |
| a word of an older book than that undo or restore is late | (a) |
| the client keeps the book of it when the rights rise | (a) |
| a late answer takes Saved away | (a) |
| the client keeps the version of a late answer | (a) |
| a late answer with something new is a word like every other | (e) |
| a late receipt is compared before it is thrown away | (a) |
| a question has a time limit | (b) |
| an answer after the limit is late | (e) |
| higher rights count in a late answer too | (c) |
| a message from an older line is a late word. When it counts like every other: | (c) |
| the same. When it is ignored, while the client still listens to that line: | (a) |
| a line that still waits for its first picture is left alone | (d) |
| an entry that a picture leaves out stays Saved only when the client knows each step of the book | (a) |
| the same, only when the rights are the same | (c) |

"At most one question for each entry" and "a late answer without news does not count" do the same work against the circle. Each alone is enough, and the program finds nothing wrong without one of them. The text has both, because the first one also keeps the number of calls small.

## What this does not cover

- It is a model of the rules, and not the code of a client. The shared stories in `packages/contract/stories/` tie the three clients to it.
- One entry of one client is followed. Of a neighbour only the messages are there. Nothing about two phones.
- The database in it is honest: a job never disappears, and only one run has two contents under one version.
- All of these sizes are small. Not every pair of disturbances stands in one run, and hardly any three.
- One kind of entry: an add. The other kinds are in it only as messages that move the book.
- No clock: a time limit can end at any moment, and the growing waits between two tries are not in it. A picture with older rights on a new line cannot come from this database.
- An undo whose target or whose `rev` nobody can read is not in it. `CONTRACT.md` says what holds then.
- A receipt from after the newest book that the client knows gives no Saved (`receipts.json`), and the client asks for a picture first. That step is not in the model.
- That an entry which is not on the screen is asked about later is not in it. The model asks at once.
