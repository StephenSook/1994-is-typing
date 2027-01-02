# The next round of the learner, written down before it runs

This page was written before the round, and the round has not run. No result stands here. This page keeps the rules.

On January 1, 2027 we changed words and rules on this page, still before the round. Until then a program could count as "learned". Now the learner drafts a map, and a person has to check it before a shop uses it. Four rules are new in the code: each try types a value that names the record, one record is found again behind a newer one, the last five records show at least two different values, and "usable" needs exactly two good records. The names of boxes have `_` in them now, as our contract wants.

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
| `chessclub` | 1: Enter | 7: Down, Down, Enter, the box `enter_last_name`, Enter, the box `enter_first_name`, Enter | 0 | no |
| `own-club` | 1: Enter | 4: Down, Enter, the box `last_name`, Enter | 0 | no |
| `own-boats` | 1: the number 1 | 3: the number 2, the box `code`, Enter | 0 | yes |

- Every program also gets its start line and its letter table. `sccv`, `camera3` and `signa` get a keyboard setting. `sccv` and `camera3` are named as Portuguese and `signa` as Italian. `dhpos` gets a longer wait for a quiet screen, one second.
- The learner keeps no yes from an earlier run.
- During a run the learner asks about keys. Our AI agent answers, and a yes holds for one key on one screen. For a screen that it has seen in an earlier run, a small script outside the learner repeats the answer that the agent gave then, for the same words at the same step. Such an answer is knowledge from an earlier run. The table of the results gives two numbers for each program: the questions, and how many of them the script answered.

## What counts as a drafted map

All of these, and the learner decides it, not we:

1. Every box that the form keeps is proven. The report lists the boxes that it leaves alone.
2. Five records were saved, found in the files by the checker, and shown again after a new start. At least one value of each record came from the program: it did not stand there before the key that looked up the record, and we typed it nowhere in that run. After the new start the record was still in the files.
3. Five more records, made after the map was fixed, came out the same way. Over these five the program showed at least two different values by itself.
4. In each of the ten tries a value that names the record was typed before the record was shown. At least one record was found again after another one was saved behind it. The two have different values in the box that names the record, both are in the file after the new start, and at least one value that the program showed by itself tells them apart.

## What counts as usable with the cloud typist

`learn/ready.py` runs once for each drafted map, with the driver of the same commit. The learner picks one box for a free text: the box that names the record, or else the first one in the form. The driver types two records into fresh copies: one begins with AA in this box, one with ZZ. A form without such a box is "not proven". Where the two stand in the order of the program is not looked at. Exactly these two records count: both must be in the files, and both must be found again after a new start. One record, or none, is not usable. Everything else counts as not usable. A yes stands for these two records and does not say that a shop can use the map.

The way to a record in `alankar` needs one word of the shop. The map leaves that place open. So the table says "yes, after a text was given" when the two records pass with that word, and never only "yes".

## What we write down whatever comes out

- All eight programs are named, also those without a map, with the reason. `learn/results.py` prints one line for each that ran and names those that did not run. It refuses other programs, a report of another commit, another driver, and more answers of the script than questions. It prints no totals. The reasons we write by hand, because the report is private.
- The two programs of our own stand in a table apart from the other six.
- If the learner refuses a record that was really saved, we say so and do not loosen the rule.
- Each program has one run. A run that breaks for a reason outside the learner, such as Docker or the computer, may be repeated once. The table then names the broken run and the reason. No other run is repeated.
- No rule, limit or key changes after the first run has started.
