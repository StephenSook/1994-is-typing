# The learner

The learner looks at one form of an old program and writes down how to fill it.

**What protects the shop is the copy.** Every run works on a throw-away copy of the files, in a closed container without a network. The shop's own files are never touched. When the learner presses a wrong key, it breaks a copy. All the rules about keys below come after that. They keep the copies useful, and nobody should trust them with real files. Use invented records, and a password that you can throw away.

```
./scripts/learn programs/sccv --run "set CLIPPER=F40;SCCV.EXE" --letters 860 \
  --conf "keyboard_layout=po 860" --language pt --menu Enter --out ~/shop/learned/sccv
```

It writes `form.json`, `map.json`, `report.json` and `page.md`. When it cannot learn the form, it writes no form. The report then says why. When an answer could help, it asks one question.

## How well it works

All of this was measured with earlier states of the learner, and [finder.json](results/finder.json) names the commit of each run. Since then the rules got stricter. No line of this list says that the learner of today passes. Its own runs stand [below the list](#the-learner-of-today).

- It wrote a tested form for our four programs. Each saved 5 of 5 test records, then 5 of 5 new ones.
- Its first try failed on every program. We repaired general faults while we looked at these same programs.
- One more program was kept sealed until the learner ran. There it still fails: two boxes are not proven, so it writes no form.
- So these results say little about a new program. On the first one that none of us had seen, it [failed 2 of 2 runs](results/blind.md). Our AI agent gave the keys there.
- We ran all five programs twice on one commit, with no change between the runs. The four product programs passed 2 of 2. The sealed one failed 2 of 2, at the same two boxes.
- To get there we ran more rounds, and they found two faults. A stricter checker refused `camera3` 2 of 2 times, because the learner took a name as the key. And one run of `sccv` failed, because the emulator was too busy to answer a look at the screen. Both are repaired, and the three red runs stay in the list.
- Two runs are few. They do not say how often the tenth run passes.
- After the blind test we repaired the faults it showed. The program of that test is a practice program now. On it, the learner finds six real boxes and no false one, types nothing into the menu, and proves six columns. It still writes no form: the program shows a saved record in other places than the form, and it leaves one value out.
- With the repaired learner we ran all programs twice more on one commit. The four product programs passed 2 of 2, and the sealed one failed 2 of 2 at the same two boxes. The practice program failed 2 of 2.
- Then another reader broke the gate for the keys and the proof of a refusal. We repaired both and ran all programs once more on one commit. The four product programs passed 1 of 1. The sealed one and the practice program failed again, in the same way as before.
- After that round one more small repair went in. Only `sccv` ran again on that code, once, and it passed.
- Nobody has tried the repaired learner on a program that none of us has seen.

Every run of these rounds, with its reason, is in finder.json. Single runs after them are not in it. The rules of the next round were [written down before it](results/learner-round.md).

### The learner of today

Earlier code called more programs learned. This code asks for more proof, and two programs that were learned before, `camera3` and `dhpos`, are no longer learned. The old results stay in finder.json under their old commit.

These are single runs from the work on the learner, one for each program, and not the counted round. An AI agent of ours gave every key and every yes.

| Program | Earlier code | This code | Why |
|---|---|---|---|
| `sccv` | learned | learned, 5 of 5 and 5 of 5 | |
| `alankar` | learned | learned, 5 of 5 and 5 of 5 | The cloud typist can use the map after one shop text is filled in. |
| `own-club` | learned | learned, 5 of 5 and 5 of 5 | Our own small program. |
| `own-boats` | learned | learned, 5 of 5 and 5 of 5 | Our own small program. |
| `camera3` | learned | not learned | It counts its records itself, and no box holds that number. The empty form already shows the number that the next record gets. So the number on the screen does not prove that a record was saved. |
| `dhpos` | learned | not learned | It writes the time of day into a file each time it starts. When a copy only looks, no file may change, and the learner cannot tell a clock in a file from a change that we made. |
| `chessclub` | not learned | not learned | The record is in the file. But after a new start the program shows it in other places than the form. |
| `signa` | not learned | not learned | Two boxes have no proven column: `societa` and `anno`. |

The first five in the table ran on commit cf5071c2, and `dhpos`, `chessclub` and `signa` on 87eb81eb. Between the two, only what was left for lists of an older learner went out.

**The file rule and its price.** A copy that only looks at a record may leave each file as it was, or exactly as an empty visit leaves it. Some programs build an index again at each start. Then the learner makes one more empty visit, on the same files that the look starts from. In these runs that cost one extra copy out of 72 for `chessclub`, and none for the others.

## What a person gives

- How the program starts, and its letter table.
- The keys to the form.
- Sometimes: the keys that show a saved record, an answer to a question of the program, new names for the boxes, or the layout of a file that is not dBase.

All of this stands in the report under `given`.

The learner asks one question at a time. All but the last kind in this table take an answer on the command line with `--answer "<question>=<answer>"`, or at the terminal, where the learner then starts again.

| Question | Answer |
|---|---|
| A question of the program, also on the way to the form | The letter or the word that goes in |
| Which key saves the record? | Keys, like `F10` or `Down Enter` |
| Where does the program keep a box? | The name of the column, or `nowhere` |
| Which letters does the shop use? | A table, like `860` |
| Which keys show a saved record? | The same as `--show` |
| Which of these keys may the learner press? | `python3 -B learn/allow.py <private folder>` shows the screen, and wants a yes or no for each key |

In the runs that we list, an AI agent of ours gave the keys to each form and answered these questions. No person did. The page /learn says "Given to it" for these. To answer them yourself, start the command at the top of this page in a terminal. It shows each screen there and asks for a yes or no for each key.

Some programs ask for a name before they show a record. Then `--show` names the box: `={last-name}` types what the saved record holds in the box `last-name`. When that value fills its place, the program goes on by itself, and an `Enter` after it stays out.

## The steps

1. Two copies without any typing. What moves there moves by itself.
2. One copy walks from box to box with invented values.
3. One ending in each copy. An ending counts only when one new living row is in the file. Two rows mean that a key after the save made one too many, so fewer keys get a try in fresh copies.
4. One key less in each copy, until the record does not land any more. Two copies must agree before a key goes.
5. One box changes in each copy. This shows which column belongs to the box.
6. Letters: only a letter that was typed, shown and stored may be typed for a person later. A letter that a box changes is left out, and the others get another try.
7. A new start of the program. The record must stand on the screen again. When the way back names no record, two more records go in. One name begins with ZZ and the other with AA. So a program that opens on the first or the last name of its list does not pass as one that opens on the last record. A list in the order of a number is not tried here. 
8. Five test records. Then five more records, made after the map is fixed.

The record needs one column that names it, and a box of the form has to fill that column. When the program counts its records in a column that no box fills, there is no form. An empty form can show the next number before anything is saved, so that number on the screen proves nothing. And a name beside the number can come twice.

A form is published when three things are true. Every box is proven. Five records were saved, found in the files by the checker, and read back after a new start. Five more records that the learner had not used before came out the same way.

## Saved

A record is saved when these things are true:

- The checker in `crates/check` finds one new living row. A row with the deleted mark is no record.
- Each stored value is the typed one. Marks and capitals that the program adds are listed.
- The screen shows the record after a new start. Each value must stand in its place. At least one box has to prove that the program read it from its file: the box that names the record does not count, no key went into that box in this run, its value was not typed anywhere in this run, and the empty form shows something else there. When no such box is left, the answer is "could not tell", and there is no form.

Only the checker says "saved". It has two more things to say. The report shows both, and so does the run on the page /learn. The cards of earlier runs there do not:

- The date is not proven. Many programs write the day by themselves, into the record or into the head of the file. The learner does not see the clock of the old computer, so it cannot say that this day is right, also when it looks right.
- A file was changed that nobody has read as a whole. Nothing is proven about such a file, and the report names it.

Each value of a try is looked for in one file, in one box, for one record.

## Is the map ready for the driver of the cloud?

Only the real driver can tell, so we ask it. The learner holds no copy of its rules.

```
python3 -B learn/ready.py <program folder> --result <private folder> --typist <program> --driver <its commit>
```

The driver gets the learned map and types two records into fresh copies. One has a name early in the alphabet, and one a late one. Where they stand in the order of the program is not looked at. Both have to be in the files, and both have to be found again after a new start. Then the map is usable with the driver of that commit. Otherwise `cloud.json` and `page.md` say "learned, not usable with the cloud typist yet", with the words of the driver. A form without a free text cannot have such names, so its map is never called usable.

So there are two numbers: how many programs were learned, and how many of these maps the driver could use. The next round writes both into finder.json.

The learner helps the driver where it can:

- A key can get words to wait for. They come from two more records, and from outside the boxes.
- When the program asks something on one row, the map names that row. It never does so for a window.
- Sometimes one letter in a box opens another window after the save. When another letter is proven, the map offers only that one, and the report says so. The browser page does not do this.

`learn/cloud.py` lets the driver of the cloud type one record into a fresh copy of the real program. [Every run of it](results/cloud-typing.md) is written down. Both run by hand and not in our checks, because that driver is not on this branch.

## Keys and questions

All keys go through one function in Rust, on our computer and in the browser page. It does not read words to find out if a key is dangerous, because nobody can read every screen right. It has a short list of what may go in without a question:

- The arrows and Tab. They move the cursor.
- The letters of a value that the learner made up, each one inside a box that is proven at that moment.
- The keys that a person gave for the way to the form, and the answers that a person gave to a question of the program.

Every other key needs a yes for exactly this key on exactly this screen. That holds for Enter, Backspace and End in a box, and for the key that saves. The question shows the screen, and what the learner does right now. When a word like "delete" stands on it, the question says so louder, and the word decides nothing.

- One question can name several keys of one screen. Each gets its own yes or no. Nobody can say yes to all at once.
- A yes holds for one key, on one screen, at one step, in one run. The steps are the way to the form, the form, the save, the leaving after it, and a look at a saved record. Another letter, another colour or another place of the cursor makes it another screen. That counts for the colour of the open box too.
- An answer belongs to one question. Before each key of it, the learner looks if exactly this question still stands there. The keys that a person gave for the save count at the save and nowhere else.
- Two things do not count: what stands in a proven box, and the digits of a clock that the learner saw going on by itself on this very screen. So one yes for Enter holds in all boxes of a form. A clock without seconds can bring a new question each minute.
- When a window lies over the form, our own letters beside it do not count either. Every cell of the window does.
- The key Delete is never asked about while a box is emptied, because there is another way to do it.
- Before the learner asks, it looks at the screen for a moment. When more than a clock moves there, nobody is asked and the key stays out.

A list from an earlier run can be given at the start with `--allowed`. These answers hold only for the same screens, and the report counts them apart. A date on the screen belongs to the screen, so such a list ends with its day.

**A free key can save too.** Some programs write a record when the cursor leaves the last box. So the walk and the saving step may change files, and that copy is thrown away after it. In every other step a changed file ends the copy, also when it changed before the first look. Only one thing passes: exactly the bytes that an empty visit to the form showed at one of two moments, when the form stands or after leaving. All files that changed must fit the same moment. No name is free. A file that is gone never passes. Some programs build an index again at each start, from the records that are there. For a program that changed a file in the two visits at the beginning, the look for a saved record gets one more empty visit, on a copy of its own that starts from the same files. When such a file is different in each run, the look ends.

The yes and the no stand in `allowed.json` in the private folder. `python3 -B learn/allow.py <private folder>` shows each open screen and asks. With `--wait <seconds>` the learner waits for that answer. Without an answer it does not press the key, and the report says which keys are open. Nobody can say yes to all at once.

Some screens can show a text that a person typed on the way, like a password. A yes for such a screen holds for one run only, and for this screen with every cell as it was. The next run asks again. The same is true for a key that is such a text. When the learner starts again after an answer, that is a new run.

A key that is only a guess comes last. The learner first tries what the program itself showed, one way after the other, so a person is asked less.

On the browser page nobody is asked. It has a fixed list for its one program, and the page shows these keys. Our AI agent looked at each of those screens and allowed them.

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
- A letter that does nothing gets one second try, because a key can be lost. Then the text stops. The last letter of a full box can move the cursor on, so the box is compared once more when the text is in.
- When the program does not take a key at all, the key is taken back, counts for nothing, and the run stops. It is not sent again.
- A box in `--show` that holds a value of the record needs the same proof. Only a text that a person wrote on the command line goes in on the way to the form.

### The small gap

The emulator is held still while the screen is compared and the key goes into its keyboard buffer. Until the old program takes the key, the emulator runs only in short moments, with a held look between them. We ask for half a millisecond. When the screen changes first, the key is taken back.

One gap stays: within one such moment the program can draw something new and take the key. On a busy computer a moment gets much longer than we ask for: the longest that we measured was 274 milliseconds. Each report holds its longest moment as `longestGapMs`, and [finder.json](results/finder.json) holds it for the last run of each program. We do not claim that the gap is closed.

The buffer cannot tell a key that was read from one that the program threw away.

### What the gate leaves out on purpose

The gate knows no meaning. It cannot tell a menu that it never saw, with an empty lit place, from a box, when no words that ask for a choice stand on it. Lines like `1. New` do not stop it, and neither does a place called `Number:`. There one of our own letters can go in, into the copy. Only the copy protects there.

Some honest forms stay closed, because a repair would make the gate weaker:

- A form that writes a file after the first boxes and then draws new ones. Nobody can tell them from the screen after a save.
- A yes or no as the last box, and a label with a question mark, like `Paid?`. They look like a last question.
- A box where letters blink.
- A date with `-` or `.` in a date column. The checker and the map know only `/`.
- A text with its length in front and old letters behind it, as Turbo Pascal can leave them. The checker wants zeros there. Our second program failed on this first, and now it writes zeros.

## Private first

The result is private to the shop. It can hold words from the shop's book, and nobody takes them out. The folder is for one user only. No command of the learner makes anything in it public. What we publish about our own programs, with invented records, we copy by hand. The files are exactly what was tested: they have the same hash.

The learner is made for a copy and for invented data. Its report holds the screens that it saw. We do not promise that no private text can get out, so give it only a password that you can throw away.

A text that a person gave to type can be a password. The map holds a name for it, like `{start-1}`. The program that types must put the real text there. One letter stays in the map only when the menu shows that letter.

Two kinds of text are private: every text that a person gave, and every old value of the shop that the learner typed again. The learner looks for them in all that it writes and prints, and hides what it finds: the report, the logs, the list of keys and the errors. This is a help and no promise. All of that goes through one place, `learn/out.py`, and a test fails when another file writes or prints by itself. `form.json` and `map.json` may not be changed after the test. So when the same search finds a private text in one of them, or among the fixed words of the form, the learner writes neither.

How much is hidden depends on the length:

- Three letters or more: every word that holds the text, also in capitals or cut off. Inside another word, four letters in a row are enough.
- Two letters: only where they stand as a word of their own.
- One letter: it is not looked for, because the gaps would tell which letter it is. Its place on the screen is hidden. As a key it has only its name.

It cannot hide a text that the program broke over two lines, or that it changed into something else in another place, for example with a blank between the letters. And a program that shows a word in curly brackets, like `{name}`, can make the map hold it as if it were the name of a text. Both faults are known and open. The copies of the program's own files hold what the program saved there. At the terminal the person sees the whole screen. So the folder stays private.

For a real shop, never write such a text on the command line. Every program on the computer can read it there, and the shell keeps it. Write `ask` in its place:

```
./scripts/learn <program folder> --run "PROGRAM.EXE" --start ask Enter --menu Down Enter --out <private folder>
```

The learner then asks at the terminal, and nothing shows while you type. Or give `--texts <file>`, with one line for each text, like `start-1=the text`. The number is the place in the row of keys. The file must belong to you alone (`chmod 600`), or it is refused.

## What it does not do

- It does not find the way through the menus. A person gives it.
- It learns one page. When a form goes on to another page, it learns the first page only.
- A box that shows other words than were typed is left alone. Nobody could see later what was typed there.
- It does not check indexes, counters and other files of the program. It lists them.
- It wants all values of a record on one screen, in the places of the form. When a program shows them on two screens or in other places, the learner writes no form.
- It does not make up the layout of a file that is not dBase.

## Two programs of our own

`learn/own/club.asm` is a small old-style program with made-up members. `learn/own/boats.asm` is a second one, with ordinary things that a careful gate can take for a danger. `python3 -B learn/own/own.py club <folder outside the repo>` builds the first and runs the learner on it, and `boats` does the same with the second. They are for work on the learner and say nothing about a real program.
