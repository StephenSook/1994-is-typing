# One person: by hand, and from the form

No run is here yet, so there is no result. These are the rules for the runs.

## The rules, written before the first run

- 20 cards of invented people (`apps/web/src/extras/versus/cards.ts`). Each card is typed once by hand into the real old program, and once into our form.
- The order is mixed by a fixed number, 1994: the cards, and which side goes first. 10 of the 20 go by hand first.
- No step is shown on either side. The person sees the card, the goal and the real screen. A button shows the next step, on both sides, for that one step, and each time is counted.
- By hand the start is the main menu of the old program, as in the shop after it was started. From the form the start is our empty form.
- One rule for the time of both sides: the clock starts when the start screen is in front of the person, the person's time ends with the key or tap that saves, and the second time ends when the entry is in the file.
- "In the file" is known in two ways. By hand: the old program is back at its menu, after one more key. From the form: our line says that the entry is saved, and that includes its own checks.
- The form may be slower until the entry is in the file. Our machine starts to type only after Save, and then it checks.
- Every run is published, also the stopped ones, the ones that were left in the middle and the ones with a wrong record. No card is done a second time in place of a bad run.
- These numbers are reported for each side, with the middle, the smallest and the largest: seconds of the person's time, seconds until it is in the file, keys, taps, wrong keys, how often help was needed. And how many records were found in the file as the card says.
- The middle takes every run that came to an end, also with a wrong record or with help. A stopped run has no time of a whole entry, so it is in the list and in the counts, and not in the middle.
- A wrong key is one that the card does not ask for at that place. Keys that take something back or move are counted as keys, and not as wrong. The card names no customer number, as in the shop, so every free number is right.
- One judge decides both sides (`bench/twin/judge.ts`): the shared checker, the old customers, the other files, and the record opened again in a fresh old computer. A run over midnight counts, with the date of its first or its last day.
- It is one person, who built the form. Before the first card the page asks if this person has used the old program before, and the answer stands with the results. With every card the person knows both sides better.
- Nothing in these rules, the cards or the way of counting is changed after the first run without a line under "Changed after the first run".

## Changed after the first run

Nothing, and there is no run yet.
