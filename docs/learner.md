# The learner

The learner looks at one form of an old program and writes down how to fill it. It works on copies in closed containers without a network. The shop's own files are never touched.

```
./scripts/learn programs/sccv --run "set CLIPPER=F40;SCCV.EXE" --letters 860 \
  --conf "keyboard_layout=po 860" --language pt --menu Enter --out ~/shop/learned/sccv
```

It writes `form.json`, `map.json`, `report.json` and `page.md`. When it cannot learn the form, it writes no form. The report then says why, and asks one question.

## How well it works

- It wrote a tested form for our four programs. Each saved 5 of 5 test records, then 5 of 5 new ones, and the box of the wrong value did not take its first letter.
- Its first try failed on every program. We repaired general faults while we looked at these same programs.
- One more program was kept sealed until the learner ran. There it still fails: two boxes are not proven, so it writes no form.
- So these results say little about a new program. On the first one that none of us had seen, it [failed 2 of 2 runs](results/blind.md). A person helps where it is stuck.
- We ran all five programs twice on one commit, with no change between the runs. The four product programs passed 2 of 2. The sealed one failed 2 of 2, at the same two boxes.
- To get there we ran more rounds, and they found two faults. A stricter checker refused `camera3` 2 of 2 times, because the learner took a name as the key. And one run of `sccv` failed, because the emulator was too busy to answer a look at the screen. Both are repaired, and the three red runs stay in the list.
- Two runs are few. They do not say how often the tenth run passes.
- After the blind test we repaired the faults it showed. The program of that test is a practice program now. On it, the learner finds six real boxes and no false one, types nothing into the menu, and proves six columns. It still writes no form: the program shows a saved record in other places than the form, and it leaves one value out.
- With the repaired learner we ran all programs twice more on one commit. The four product programs passed 2 of 2, and the sealed one failed 2 of 2 at the same two boxes. The practice program failed 2 of 2.
- Then another reader broke the gate for the keys and the proof of the bad record. We repaired both and ran all programs once more on one commit. The four product programs passed 1 of 1. The sealed one and the practice program failed again, in the same way as before.
- After that round one more small repair went in: when a box changes a letter that we typed, the proof of its refusal is kept. Only `sccv` ran again on that code, once, and it passed.
- Nobody has tried the repaired learner on a program that none of us has seen.

Every run, with its reason, is in [finder.json](results/finder.json).

## What a person gives

- How the program starts, and its letter table.
- The keys to the form.
- Sometimes: the keys that show a saved record, an answer to a question of the program, new names for the boxes, or the layout of a file that is not dBase.

All of this stands in the report under `given`.

The learner asks one question at a time. Each question takes an answer: on the command line with `--answer "<question>=<answer>"`, or at the terminal, where the learner then starts again.

| Question | Answer |
|---|---|
| A question of the program, also on the way to the form | The letter or the word that goes in |
| Which key saves the record? | Keys, like `F10` or `Down Enter` |
| Where does the program keep a box? | The name of the column, or `nowhere` |
| Which letters does the shop use? | A table, like `860` |
| Which keys show a saved record? | The same as `--show` |

Some programs ask for a name before they show a record. Then `--show` names the box: `={last-name}` types what the saved record holds in the box `last-name`. When that value fills its place, the program goes on by itself, and an `Enter` after it stays out.

## The steps

1. Two copies without any typing. What moves there moves by itself.
2. One copy walks from box to box with invented values.
3. One ending in each copy. An ending counts only when one new living row is in the file. Two rows mean that a key after the save made one too many, so fewer keys get a try in fresh copies.
4. One key less in each copy, until the record does not land any more. Two copies must agree before a key goes.
5. One box changes in each copy. This shows which column belongs to the box.
6. Letters: only a letter that was typed, shown and stored may be typed for a person later. A letter that a box changes is left out, and the others get another try.
7. A new start of the program. The record must stand on the screen again.
8. Five test records and one bad record. Then five more records, made after the map is fixed.

The record needs one column that names it. A number that the program gives out itself comes first, because nobody typed it. Then comes a typed column. A name is a weak choice, because two people can have the same one.

A form is published only when all ten records land and the bad one is refused.

The refusal has its own proof. The wrong value must have gone into its own box. Then the box did not take it, or the program stayed there, or our check found no such record in the file. A run that stopped somewhere else, or broke, proves nothing. The same holds when nobody could read the file after that. Then no form is written. The page that learns in the browser asks the same rule. The report keeps the reason, like `its box did not take letter 1 of 5`.

A row with only some of the typed values is not called a record. It helps to find the way, and the checker decides.

## Saved

A record is saved when three things are true:

- The checker in `crates/check` finds one new living row. A row with the deleted mark is no record.
- Each stored value is the typed one. Marks and capitals that the program adds are listed.
- The old program shows the record after a new start.

## Keys and questions

All keys go through one function in Rust. It knows the words for delete, post, close, purge, print and format in the languages of our programs. Such a key is not pressed.

It finds the name of a key and the words beside it: `F2=Delete`, `<F2> Delete`, `Delete <F2>`, `Delete record<F2>`. When a line can be read in two ways, both keys are stopped. Tests ask this for every key that our hands and the browser page can send. It does not see a danger that stands on another line than its key, or a name of a key that it does not know.

A question gets Yes only when its own words are harmless and nothing near it is dangerous. For words that we do not know, the learner presses nothing. A person must read the whole question.

This part and the next two hold for the learner that runs on our computer. The page that learns in the browser is weaker: it asks the gate only before the first letter of a text, and it does not ask for the proof of the box. It works on a practice copy only.

Text goes only into a proven box of the form. The lit line of a menu looks like a box, and one letter there can start "delete all". So the same gate asks for proof before each text:

- The cursor stands in the place, and the learner saw the form open.
- The program did not wait in this place before the form opened, and no words of an earlier screen stand there.
- After a file changed, the place must have been in the form from its first moment.
- When words stand in the place, the cursor must walk inside them. The bar of a menu jumps.

- No words in front of the place ask for a choice, no list of keyed lines like `2. Delete` stands on the screen, and no open question. The colour of these words does not matter. A keyed line counts as a box of the form only when a real box stands behind its words.
- The first letter must not be the letter of a dangerous line, like the `D` of `D. Delete all`.

Without proof nothing is sent, and the form ends there.

### One rule for each letter

Each letter goes in only after the whole screen was compared with the one that the gate said yes to, box included. After each letter the box must show exactly what was typed so far, as typed or in capitals, or the text stops.

- Fill, printed marks and the zeros of a number do not count. An old value may still stand behind the letters.
- Beside the box only a number may change, like a sum that runs along. The digits and marks of a clock may change too. A letter never may.
- Enter and the keys that empty a box follow the same rule.
- A letter that does nothing gets one second try, because a key can be lost. Then the text stops.
- When the program does not take a key at all, the key is taken back, counts for nothing, and the run stops. It is not sent again.
- A box in `--show` that holds a value of the record needs the same proof. Only a text that a person wrote on the command line goes in on the way to the form.

### The small gap

The emulator is held still while the screen is compared and the key goes into its keyboard buffer. Until the old program takes the key, the emulator runs only in short moments, with a held look between them. We ask for half a millisecond. When the screen changes first, the key is taken back.

One gap stays: within one such moment the program can draw something new and take the key. On a busy computer a moment gets much longer than we ask for: the longest that we measured was 274 milliseconds. Each report holds its longest moment as `longestGapMs`, and [finder.json](results/finder.json) holds it for the last run of each program. We do not claim that the gap is closed.

The buffer cannot tell a key that was read from one that the program threw away.

### What the gate leaves out on purpose

The gate knows no meaning. It cannot tell a menu that it never saw, with an empty lit place and no words that ask for a choice or name a key, from a box. There one letter can go in.

Some honest forms stay closed, because a repair would make the gate weaker:

- A form that writes a file after the first boxes and then draws new ones. Nobody can tell them from the screen after a save.
- A yes or no as the last box, and a label with a question mark, like `Paid?`. They look like a last question.
- A form beside two or more keyed lines, and a value whose first letter starts a dangerous line on the same screen.
- A box where letters blink.
- A date with `-` or `.` in a date column. The checker and the map know only `/`.
- A text with its length in front and old letters behind it, as Turbo Pascal can leave them. The checker wants zeros there. Our second program failed on this first, and now it writes zeros.

## Private first

The result is private to the shop. It can hold words from the shop's book, and nobody cleans it. The folder is for one user only, and it is never in the repo. The files are exactly what was tested: they have the same hash.

A text that a person gave to type can be a password. The map holds a name for it, like `{start-1}`. The program that types must put the real text there. One letter stays in the map only when the menu shows that letter.

For a real shop, never write such a text on the command line. Every program on the computer can read it there, and the shell keeps it. Write `ask` in its place:

```
./scripts/learn <program folder> --run "PROGRAM.EXE" --start ask Enter --menu Down Enter --out <private folder>
```

The learner then asks at the terminal, and nothing shows while you type. Or give `--texts <file>`, with one line for each text, like `start-1=the text`. The number is the place in the row of keys. The file must belong to you alone (`chmod 600`), or it is refused.

## Sharing

```
./scripts/learn share <private folder> --to <folder>
```

A text goes out only when it is proven:

- It is a fixed value of our contract, or a fixed sentence of the learner.
- Or it stands, letter for letter, in a file that the program came with. The manifest names these files and their hashes. A file of the shop's book is no proof.
- Or a person said yes to exactly this text. The list is `confirm.json` in the private folder.

When one text is not proven, nothing goes out. The step names the field and not the word. It changes nothing: the files go out byte for byte.

## What it does not do

- It does not find the way through the menus. A person gives it.
- It learns one page. When a form goes on to another page, it learns the first page only.
- A box that shows other words than were typed is left alone. Nobody could see later what was typed there.
- It does not check indexes, counters and other files of the program. It lists them.
- It wants all values of a record on one screen, in the places of the form. When a program shows them on two screens or in other places, the learner writes no form.
- It does not make up the layout of a file that is not dBase.

## Two programs of our own

`learn/own/club.asm` is a small old-style program with made-up members. `learn/own/boats.asm` is a second one, with ordinary things that a careful gate can take for a danger. `python3 -B learn/own/own.py club <folder outside the repo>` builds the first and runs the learner on it, and `boats` does the same with the second. They are for work on the learner and say nothing about a real program.
