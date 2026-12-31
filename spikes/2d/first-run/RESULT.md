# The first run, as it came

Run on 2026-12-31 at 01:30 EST, 40 s, five copies, script hash 4bf577f3... The result never changes. How it is shown did change once, see the end.

**The script said SAVED for 5 of 5 copies. That is false. 0 of 5 records landed.**

| Question | Answer | Proof |
|---|---|---|
| What did the script say? | SAVED five times: one new row in `ATLETI.DBF` with 83137 and 93174 in it | `log.txt` |
| What is in the file? | One new row with those two numbers, **marked as deleted** (a star in its first byte) in all five | `second-look.txt` |
| What does the program show? | Nothing. Its own screen for changing a record looks the same with the saved folder and with the untouched one | Asked for athlete number 1, the program shows none of our numbers. For a record that did land, the same keys show them (docs/spikes/2d.md). The first two screens we compared are kept outside the repo, hashes in `ORIGINALS.sha256` |

What happened: the program makes a row when the form opens. Its rule is that an athlete with no race time is not kept: it marks the row deleted. The script never reached the race times. It then found its numbers in the file and did not look at the star that means deleted.

(Corrected later. We first wrote here that Esc deletes the row and that F10 would save it. The source code, read after the first run, shows the rule above.)

Boxes it found: the club (a number from the old club list, taken), last name, first name. It never left the fourth box, the sex: one letter wide, it takes only certain letters and refused every number. The script typed an 8 to test if it was still there, the 8 was already on the screen, so nothing changed, and it wrongly believed it had moved on. It never reached the year or the six race times.

Our own second look had the same blind spot: its first version counted the deleted row as a new record. Opening the program again showed the truth. The check for the star was added after this run.

## What was taken out of this folder

Changed on 2026-12-31 01:53 EST, after a security review. The program's own tables come from real swimming meets, and this repo is public.

- `log.txt`: in five places the script had written the name of a club from the old club list, with its number. Each now reads "[old record, 23 letters]". Nothing else in the log changed.
- The full screens and the two reopened screens are out. They also show the title and the place of a real event.
- The originals are kept outside the repo. `ORIGINALS.sha256` has their hashes.
