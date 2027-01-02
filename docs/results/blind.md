# A blind test of the learner

These rules were written and pushed before the program was opened. The result will stand below them, good or bad.

## The seal

- An agent that did not build the learner picked one old program with an open licence: the first one that fits, in the order of its search. It wrote down 42 others and the reason for each no.
- Nobody who works on the learner knows the name. We know this much: from about 1989 or 1990, it keeps members, six boxes by its source, a menu before the form.
- Name, address, commit and the hash of every file stand in an envelope. The SHA-256 of the envelope is `dd1689a418e95afaaff75a774ec93d8062cbe222fce152905e06ff5cd3f5d689`.

## The rules

1. The learner is frozen first. Its commit is written here before the envelope is opened, and it is not changed until the result stands here.
2. A person gives only what `docs/learner.md` allows: the start line, the letter table, the keys to the form, and the keys that show a record. Every gift is listed. An answer to one of the learner's questions counts as a gift too.
3. The first run counts. It is written down also when it fails. After it, one more run is allowed, with more gifts and the same code. Both results stand here.
4. It passes only when a form is written, 5 of 5 test records and 5 of 5 new ones are in the program's own file, and the bad record is refused.
5. When the learner says "saved" and the record is not in the file, that is counted apart, as a false yes. One false yes is worse than no form.
6. If the program does not start in our emulator, that is written down too, and it is no pass. Then a new program is sealed.

## The frozen learner

Commit `bd98d1f5265cad6f0cf55d3db8393d66ceef8e12`, written here on Dec 31, 2026, 10:53 AM EST, before the envelope was opened. The folders `learn/`, `crates/` and `emulator/` do not change until the result stands below.

## The result

**It failed, both times.** We ran it twice on December 31, 2026, on the frozen commit. The seal and the hash of every file were right.

The program is ChessClubDB, "Chess Club Program" version 2.1, by Stephen W. Makonin. Its screen says 1989, its source says 1990. The licence is the Mozilla Public License 2.0, and it stands at https://github.com/smakonin/ChessClubDB. It starts in our emulator, and it saves a record that a person types.

| | Run 1 | Run 2 |
|---|---|---|
| Form written | no | no |
| Real boxes found | 6 of 6 | 6 of 6 |
| Boxes that are no box | 1 | 1 |
| Test records | 0 of 5, not reached | 0 of 5, not reached |
| New records | 0 of 5, not reached | 0 of 5, not reached |
| Bad record | not tried | not tried |
| False yes | 0 | 0 |

An AI agent of ours gave: the folder with its source file, the start line `CHESSCLB.EXE`, letter table 437, `Enter` to the form, and `Down Down Enter` to look at a member. In run 2 the agent also answered the question of the learner, "Which key saves the record?", with "Enter". The learner has no way to use that answer, so nothing changed.

What went wrong:

- After the last box this program saves and goes back to its menu. The menu had been on the screen the whole time. The learner took the lit line of the menu for a seventh box and typed into it.
- One letter of that text opened a second, empty record. The learner accepts one new record only, so it said "no record". The first record was in the file with all six values.
- It typed free text into a menu where one letter starts an item. One of those items deletes all members after a question. No delete happened. A learner must never type there, and this one did.

From here on this program is known to us. A repair can use it, but it is no blind test any more. The next blind test needs a new sealed program.

# The second blind test

Written and pushed while the learner is being repaired, and before the second program is opened. The rules above hold, with these changes.

## The seal

- The same agent went on with its search and took the next program that fits. It did not see the learner's code.
- Nobody who works on the learner knows the name. We know this much: from 1993, it keeps personal money records, 13 boxes on its first form by its own files, an open licence, 17 files with 109,789 bytes.
- The SHA-256 of the envelope is `e4f20e042e920e731d0743cc75117c00937dfb54b680162687fea2ab05317fac`.
- It is harder than the first one. It does not write dBase files. It has record files of its own, and nothing in them says where a column starts. We keep it anyway, because to look for an easier one would spoil the test.

## The rules that differ

1. Only the first form is tested. The second one needs a record of the first.
2. The learner does not get the source or the envelope.
3. The person may give the layout of the record file, as `docs/learner.md` allows. The tester works it out from files that the program wrote on throw-away copies, never from the source. It counts as a gift, and the result says so in its first line.
4. If the tester can not work out the layout, or the program does not start, that is written down, and it is no pass.

## Rules changed on January 1, 2027, before the envelope was opened

The second program is still sealed, and nobody who works on the learner has seen it. These rules were written first. Where they differ from the rules above, they replace them for the second test. The first test keeps its result.

**The bad record is not tested any more.** The old rule 4 wanted a wrong value to be refused. We took this check out of the learner. A box can drop a letter, or a run can stop halfway, and then "no file changed" looks the same as a refusal. Three reviews in a row found a new way to get that answer wrong. So the learner does not say it any more, and the test does not count it. This makes the test easier by one point, and we say so beside the result.

**Who answers.** An AI agent of ours gives the keys and answers the questions. No person does.

**What the first run is.** It is everything from the first start of the learner to its last word, with no change to the code. When the learner asks a question, gets an answer and starts again, that still is the same run. Each such restart is counted. One more run is allowed after it, with more gifts and the same code. Both are written down in full, and the first one is the result.

**What is counted, for each run:**

- each key of a path and each word that was given
- each answer to a question of the learner or of the program
- each key on a screen that got a yes, and each that got a no
- each restart, and why
- the layout of the record file. It is worked out only from records that the program wrote on throw-away copies, and the result says from which.

**The 13 boxes.** The envelope says 13, by the files of the program. Each one gets exactly one of four words: learned, filled in by the program, left out, or not proven. The result names how many of each. The test is passed only when a form is written, every box that a person fills in is learned, and 5 of 5 test records and 5 of 5 new ones are in the file and were shown again. A form that leaves out a box which a person fills in is written down as "a part of the form", and it is no pass.

**The new records.** Five numbers in a row decide their values. At each start of the learner the computer draws the first one, between 1000 and 66,535. Nobody picks it, and the switch `--unseen` stays unused. The learner makes the records only after the map is fixed. The files of every copy stay in the private folder of the run. The tester looks for all ten records there in a second way, without the code of the learner, and keeps the folders of both runs.

**The typist of the cloud is a second result.** It gets two records. One begins with AA and one with ZZ, in the box that names the record, or else in the first box for a free text. That box need not be a name. Its result does not change the first one. (Corrected on January 1, 2027, before the envelope was opened: this line spoke of an early and a late name.)

**What is frozen.** The commit, the image of the emulator and the built learner, each with its hash, are written here before the envelope is opened.

## The second result

Not run yet.
