# The next round of the learner, written down before it runs

This page was written before the round, and the round has not run. No result stands here. This page keeps the rules.

## What runs

Eight old programs, one run each, all on the same commit. Nothing in the repository changes between the first run and the last. At most two run at the same time.

- Five are old programs that other people wrote: `sccv`, `alankar`, `camera3`, `dhpos` and `signa`.
- One more old program is `chessclub`. It was the program of an earlier blind test. It is a practice program now, and its result here says nothing about a program that we have not seen.
- Two are small programs of our own, `own-club` and `own-boats`. Everything in them is made up.

We have worked with all eight before. So this round is no blind test.

## What each program is given

An AI agent of ours found these keys and words in earlier work. No person gave them. "To the form" and "to a saved record" count each key, each word and each box name as one.

| Program | To the form | To a saved record | Answers to a question of the program | Layout of the file |
|---|---|---|---|---|
| `sccv` | 1: Enter | 0 | 1: No | no |
| `alankar` | 6: Down five times, Enter | 11: Down five times, Enter, F7, one word of the shop, Enter, the box `name`, Enter | 0 | no |
| `camera3` | 3: one word at the start, Right, Enter | 7: Right, Down, Down, Enter, Enter, the letter F, Enter | 1: Confirm | no |
| `dhpos` | 9: Enter three times, 3, Enter, 2, Enter, End, Down | 0 | 0 | yes |
| `signa` | 3: Enter three times | 0 | 1: Confirm | no |
| `chessclub` | 1: Enter | 7: Down, Down, Enter, the box `enter-last-name`, Enter, the box `enter-first-name`, Enter | 0 | no |
| `own-club` | 1: Enter | 4: Down, Enter, the box `last-name`, Enter | 0 | no |
| `own-boats` | 1: the number 1 | 3: the number 2, the box `code`, Enter | 0 | yes |

- Every program also gets its start line and its letter table. `sccv`, `camera3` and `signa` get a keyboard setting. `sccv` and `camera3` are named as Portuguese and `signa` as Italian. `dhpos` gets a longer wait for a quiet screen, one second.
- The learner keeps no yes from an earlier run.
- During a run the learner asks about keys. Our AI agent answers, and a yes holds for one key on one screen. For a screen that it has seen in an earlier run, a small script outside the learner repeats the answer that the agent gave then, for the same words at the same step. Such an answer is knowledge from an earlier run. The table of the results gives two numbers for each program: the questions, and how many of them the script answered.

## What counts as learned

All of these, and the learner decides it, not we:

1. Every box that the form keeps is proven. The report lists the boxes that it leaves alone.
2. Five records were saved, found in the files by the checker, and shown again after a new start. At least one value of each record came from the program: it did not stand there before the key that looked up the record, and we typed it nowhere in that run. After the new start the record was still in the files.
3. Five more records, made after the map was fixed, came out the same way, and the program showed at least two different values by itself.

## What counts as usable with the cloud typist

`learn/ready.py` runs once for each learned map, with the driver of commit 56cb0092. The learner picks one box for a free text: the box that names the record, or else the first one in the form. The driver types two records into fresh copies: one begins with AA in this box, one with ZZ. A form without such a box is "not proven". Where the two stand in the order of the program is not looked at. Both must be in the files, and both must be found again after a new start. Everything else counts as not usable.

The way to a record in `alankar` needs one word of the shop. The map leaves that place open. So the table says "yes, after a text was given" when the two records pass with that word, and never only "yes".

## What we write down whatever comes out

- All eight programs are named, also those that are not learned, with the reason. `learn/results.py` prints one line for each, and it refuses a folder with fewer or other programs. It prints no totals. The reasons we write by hand, because the report is private.
- The two programs of our own stand in a table apart from the other six.
- If the learner refuses a record that was really saved, we say so and do not loosen the rule.
- Each program has one run. A run that breaks for a reason outside the learner, such as Docker or the computer, may be repeated once. The table then names the broken run and the reason. No other run is repeated.
- No rule, limit or key changes after the first run has started.
