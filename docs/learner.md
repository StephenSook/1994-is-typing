# The learner

The learner looks at one form of an old program and writes down how to fill it.

**What protects the shop is the copy.** Every run works on a throw-away copy of the files, in a closed container without a network. The shop's own files are never touched. When the learner presses a wrong key, it breaks a copy. All the rules about keys below come after that. They keep the copies useful, and nobody should trust them with real files.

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
| Which of these keys may the learner press? | `python3 -B learn/allow.py <private folder>` shows each screen and asks for each key |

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

A form is published only when all ten good records land and the bad one is kept out.

### What became of the bad record

One function in Rust decides this, on our computer and in the browser page. It gets the raw things: the files before, the files after, every screen with the key between them, and where each typed letter came from. It gets no opinion of the learner. Its answers are:

| Answer | When | Form |
|---|---|---|
| Refused | The wrong value was typed into its own box. Every table was read whole before and after. No row is new, and none is changed. | can be written |
| Kept out, but unfinished | The checker finds no such record, but a new row stayed in the file. The report names its columns. | can be written, and the page says it |
| Saved | The bad value stands in a living row | never |
| An old row changed | Any row that was there before is another one now | never |
| Nobody can say | A file could not be read, or the value never came to its box | never |

@DHPOS@

## Saved

A record is saved when three things are true:

- The checker in `crates/check` finds one new living row. A row with the deleted mark is no record.
- Each stored value is the typed one. Marks and capitals that the program adds are listed.
- The old program shows the record after a new start. Each value must stand in its place on a screen after that start, and nobody typed it in that run. The value that finds the record proves nothing by itself: at least one other box must come from the program.

Only the checker says "saved". It has two more things to say, and the report and the page show both:

- The date is not proven. Many programs write the day by themselves, into the record or into the head of the file. The learner does not see the clock of the old computer, so it cannot say that this day is right, also when it looks right.
- A file was changed that nobody has read as a whole. Nothing is proven about such a file, and the report names it.

Each value of a try is looked for in one file, in one box, for one record.

## Is the map ready for the driver of the cloud?

A tested map can still be of no use to the program that types in the cloud. So the page and the report say it each time, under `notReady`. An empty list means that the driver can use the map.

- No text of a person and no value of a record stands in the keys. The driver types the value of a box by itself, so the way back to a record ends in front of that box.
- The first key of each part has words to wait for. They stood at the same place in two more proven records, outside of the boxes.
- No key of the map is one that the screen calls dangerous.
- While a value goes in, its box shows the value and nothing else. The cash register draws bars in the free part of its box. The learner knows that form, and the driver of the cloud cannot read its boxes yet. So that program counts as learned, and as not usable with the driver.
- Some maps show the newest record after a new start without asking for it. Then the learner saves two more records: one that comes first in the order of the names, and one that comes last. When the program does not show both, the map is not ready.

`learn/cloud.py` lets the driver of the cloud type one record into a fresh copy of the real program. It runs by hand and not in our checks, because that driver is not on this branch.

## Keys and questions

All keys go through one function in Rust, on our computer and in the browser page. Nobody can read every screen right, so it does not try to. Its rule is short:

- It looks for a word like delete, post, close, purge, print or format, in the languages of our programs, anywhere on the screen. Colour, frames, brackets and spaces between the letters do not matter.
- When such a word stands there, only Esc, Tab and the arrows go in. They move or leave.
- Every other key needs a person who says yes to this key on exactly this screen. One other letter, one other colour or another place of the cursor makes it another screen. Our own values in their boxes do not count.
- When a window opens over a form, some of our letters can still look out on its left side. They do not count either, but only in a box that was proven to hold our text just before, and only while letter and colour are unchanged and the cursor is not there. Every cell of the window counts, and so do its place, its size and the letters on its right side.
- In the boxes of a form, one yes covers one kind of key on that form. The kinds are: our own invented text, which also comes out again with Backspace, and each of Enter, Home and End by itself. A person decides all of them in one look, and can take one out. The question shows the dangerous words of the screen and says how far the yes goes.
- Such a yes holds only while everything outside the boxes is the same as before, no question stands on the screen, and the cursor stands in a box of this form. Backspace also needs a letter of ours in that box. When a key does more than move the cursor or change its own box, the yes ends, and the next question says what happened. That question names the key twice: for the other boxes, and for the box where it did more. The same happens when a copy stops before anybody could see what the key did.
- A yes for a form never covers a key that the screen itself calls dangerous. With `D-delete` or `[D]elete` on the screen that is the letter d, also in the middle of our own text. The other letters go on. The words on both sides of a letter or a key count, because nobody can tell for sure which ones belong to it. So `Delete customer (D)` counts too. It also never covers an F key, Esc, or a key on a screen that asks something. It also does not cover a value from the shop's own book or a text that a person gave.
- The key Delete is never asked about while a box is emptied, because there is another way to do it. Where a dangerous word stands, it stays out.
- Before the learner asks a person, it looks at the screen for two seconds. When anything but a time of day and the cursor moves there, nobody is asked and the key stays out.
- One more thing does not count: the digits of a time of day, like `14:05:09` or `2:05:09pm`, that the learner saw going on by itself on this very screen. A time that stands still counts. Some programs take the cursor along while they draw the clock. Then its place on the clock does not count, and the one other place where it rests does. When it goes between two other places, or was seen on the clock only, the screen has no name. Nobody is asked, and the learner stops and says so.

It does not try to find out which key the word belongs to. So it asks too often. `@ASKS@`

The key names on a screen are read in two ways. A short reading finds the key that opens a new record. There, the word of a key ends at the next key, and the second name in `DEL-delete` is a word and no key. A key that deletes or leaves is never taken for a new record. All checks that keep a key out use a wide reading instead. Every key name counts there, its words go on to the end of the line, and keys that stand together share their words. So in `F10 or Enter: OK` both keys are an answer.

The yes and the no stand in `allowed.json` in the private folder. `python3 -B learn/allow.py <private folder>` shows each open screen and asks. With `--wait <seconds>` the learner waits for that answer. Without an answer it does not press the key, and the report says which keys are open. Nobody can say yes to all at once.

Some screens can show a text that a person typed on the way, like a password. A yes for such a screen holds for one run only, and for this screen with every cell as it was. The next run asks again. The same is true for a key that is such a text. When the learner starts again after an answer, that is a new run.

A key that is only a guess comes last. The learner first tries what the program itself showed, one way after the other, so a person is asked less.

On the browser page nobody can allow a key. There such a word stops the copy.

What it does not see: a word that is broken over two lines, a word that it does not know, and a danger that has no word on the screen.

A question gets Yes only when its own words are harmless. For words that we do not know, the learner presses nothing. A person must read the whole question.

Text goes only into a proven box of the form. The lit line of a menu looks like a box, and one letter there can start "delete all". So the same gate asks for proof before each text:

- The cursor stands in the place, and the learner saw the form open.
- The program did not wait in this place before the form opened, and no words of an earlier screen stand there.
- After a file changed, the place must have been in the form from its first moment.
- When words stand in the place, the cursor must walk inside them. The bar of a menu jumps.
- No words in front of the place ask for a choice, and no question is open. The colour of these words does not matter.

Without proof nothing is sent, and the form ends there.

### One rule for each letter

Each letter goes in only after the whole screen was compared with the one that the gate said yes to: every cell, every colour and the cursor, also where a clock runs. When anything differs, the gate is asked again. After each letter the box must show exactly what was typed so far, as typed or in capitals, or the text stops.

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

The gate knows no meaning. It cannot tell a menu that it never saw, with an empty lit place, from a box, when no dangerous word and no words that ask for a choice stand on it. Lines like `1. New` do not stop it. There one letter can go in, into the copy.

Some honest forms stay closed, because a repair would make the gate weaker:

- A form that writes a file after the first boxes and then draws new ones. Nobody can tell them from the screen after a save.
- A yes or no as the last box, and a label with a question mark, like `Paid?`. They look like a last question.
- A box where letters blink.
- A date with `-` or `.` in a date column. The checker and the map know only `/`.
- A text with its length in front and old letters behind it, as Turbo Pascal can leave them. The checker wants zeros there. Our second program failed on this first, and now it writes zeros.

## Private first

The result is private to the shop. It can hold words from the shop's book, and nobody takes them out. The folder is for one user only, and it is never in the repo. The files are exactly what was tested: they have the same hash.

A text that a person gave to type can be a password. The map holds a name for it, like `{start-1}`. The program that types must put the real text there. One letter stays in the map only when the menu shows that letter.

Two kinds of text are private: every text that a person gave, and every old value of the shop that the learner typed again. The learner hides them in all that it writes and prints: the report, the logs, the list of keys and the errors. All of that goes through one place, `learn/out.py`, and a test fails when another file writes or prints by itself. `form.json` and `map.json` may not be changed after the test. So when the same search finds a private text in one of them, or among the fixed words of the form, the learner writes neither.

How much is hidden depends on the length:

- Three letters or more: every word that holds the text, also in capitals or cut off. Inside another word, four letters in a row are enough.
- Two letters: only where they stand as a word of their own.
- One letter: it is not looked for, because the gaps would tell which letter it is. Its place on the screen is hidden. As a key it has only its name.

It cannot hide a text that the program broke over two lines, or that it changed into something else in another place. The copies of the program's own files hold what the program saved there. At the terminal the person sees the whole screen. So the folder stays private.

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
