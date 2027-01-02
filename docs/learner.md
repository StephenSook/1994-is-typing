# The learner

The learner is a helper. It looks at one form of an old program and drafts a map: where each box stands, and which keys save a record. **A person has to check the map before a shop uses it.** "Learner" is only its name. We do not say that it has learned a program.

**What protects the shop is the copy.** Every run works on a throw-away copy of the files, in a closed container without a network. The shop's own files are never touched. When the learner presses a wrong key, it breaks a copy. All the rules about keys below come after that. They keep the copies useful, and nobody should trust them with real files. Use invented records, and a password that you can throw away.

```
./scripts/learn programs/sccv --run "set CLIPPER=F40;SCCV.EXE" --letters 860 \
  --conf "keyboard_layout=po 860" --language pt --menu Enter --out ~/shop/drafts/sccv
```

`--out` names a new folder, so each run needs another name. The helper makes it and writes `form.json`, `map.json`, `looks.txt`, `report.json` and `page.md` into it. When it finds no map, it writes only the report and `page.md`. They say why, and when an answer could help, they name one question. When something has the name already, also a link or an empty folder, it stops before it writes or changes anything.

## How well it works

**These are old numbers**, up to [what a person gives](#what-a-person-gives), in the words that we used then. They come from earlier states of the learner. "Passed" and "a tested form" mean only that the run did what the rules of that day asked. The results stand in [finder.json](results/finder.json). Since then the rules got stricter. No line of this list says that the learner of today passes. Later runs stand [below the list](#the-drafts-of-january-2-2027).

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

Every run of these rounds, with its reason, is in finder.json. Single runs after them are not in it.

### The drafts of January 2, 2027

**The number is 3 of 8.** It was counted with an older, stricter rule: ten records had to be typed, saved and found again by a lookup after a new start. We took that rule out, because it could be fooled, and the helper now gives [no verdict at all](#what-the-helper-says-at-the-end). So a program like `alankar` can get a draft today only because a check is gone. We do not count that as a success: the number stays 3 of 8, and `alankar` stays "no map".

After that change `sccv` ran once more, with commit `63bf43ec`: a draft, 10 of 10 records typed to the end, 10 found in the file byte for byte, in 801 seconds. An AI agent answered 2 questions, and a script repeated 11 answers of earlier runs. The other seven did not run again, so we do not know what they give today.

For these 3 the drafted map typed 10 records and the run of that day found them again. One run each. An AI agent answered the questions. Two of these three programs are small ones of our own, so only one of them was written by other people. A person has to check each map before a shop uses it, and nobody has done that yet.

Four of the eight ran again that day, with commit `4b2e633733e6e2d83b26ada0cb6a57ff51a80de7`.

Programs that other people wrote:

| Program | Map drafted | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |
|---|---|---|---|---|---|---|---|---|---|
| sccv | yes | 5 of 5 | 5 of 5 | yes | 122 | 0 | 823 | 11 | 11 |
| alankar | no | not reached | not reached | - | 58 | 0 | 653 | 17 | 15 |

Small programs of our own:

| Program | Map drafted | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |
|---|---|---|---|---|---|---|---|---|---|
| own-club | yes | 5 of 5 | 5 of 5 | no | 61 | 0 | 484 | 4 | 4 |
| own-boats | yes | 5 of 5 | 5 of 5 | no | 84 | 0 | 763 | 44 | 44 |

**`alankar` got no map.** With commit `a255e9dd`, one day earlier, it got one. Then a rule got stricter: only what was typed before the whole record stood on the screen for the first time counted as a lookup. The address book of this program opens with a record on the screen, and after the new start that was our record. Nobody had asked for it yet. Then the keys of the person emptied the form, the name went in, and the record came back. That second look did not count.

"Questions" are screens with keys that need a yes. An AI agent of ours answered them. For a screen that it knew from an earlier run, a script outside the learner repeated its answer, and the last column counts these. "Cloud typist" is the driver of the same commit with two records. The script of that trial is no longer in the repo:

- `sccv`: both records were saved and found again.
- `own-club`: the driver refuses, because one key of the map would go in without a look at the screen.
- `own-boats`: an AI agent gave the two menu letters that the map leaves open. Then the driver stops at a help line that the map does not know.

The other four, `camera3`, `dhpos`, `signa` and `chessclub`, got no map in [the state before](#the-state-before). We did not run them again, because no change touches the reason.

These are single runs while we worked. One run does not say how often the next one passes.

### The state before

This is history, with the words of its table as we wrote them then. "Learned" in it means that ten records were saved and shown again by the rules of that commit. It did not check that each look typed a value that names the record.

Commit `764695395030aff04a726a7a6d9959b91ad5f6f7`, one run for each program.

Six programs that other people wrote:

| Program | Learned | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |
|---|---|---|---|---|---|---|---|---|---|
| sccv | yes | 5 of 5 | 5 of 5 | yes | 121 | 0 | 943 | 10 | 9 |
| alankar | yes | 5 of 5 | 5 of 5 | yes, after a text was given | 80 | 0 | 844 | 18 | 17 |
| camera3 | no | not reached | not reached | - | 25 | 0 | 342 | 6 | 6 |
| dhpos | no | not reached | not reached | - | 10 | 0 | 243 | 10 | 10 |
| signa | no | not reached | not reached | - | 64 | 0 | 768 | 12 | 6 |
| chessclub | no | not reached | not reached | - | 68 | 1 | 221 | 5 | 5 |

Two small programs of our own:

| Program | Learned | Test records | New records | Cloud typist | Copies | Control visits | Seconds | Questions | Answered by a script |
|---|---|---|---|---|---|---|---|---|---|
| own-club | yes | 5 of 5 | 5 of 5 | no | 60 | 0 | 496 | 4 | 4 |
| own-boats | yes | 5 of 5 | 5 of 5 | no | 83 | 0 | 770 | 42 | 42 |

- An AI agent of ours gave the keys and answered the questions. For a screen that it knew from an earlier run, a script outside the learner repeated its answer. The last column counts these.
- The first run of `own-boats` broke. All ten records had passed, and then the learner could not read the layout file any more. Our test script had put that file into the folder for the results, and there the learner takes the rights of every folder away. The script puts it elsewhere now, and the table shows the one repeated run.
- A control visit is one more copy. In these eight runs only `chessclub` needed one.

Why four programs got no map:

- `camera3`: no box names one record alone, or the program counts its records in a column that no box fills.
- `dhpos`: the program changes one of its files by itself while the copy only looks. Then the learner trusts that copy no more.
- `signa`: no column is proven for the boxes `societa` and `anno`.
- `chessclub`: the record is in the file, but after a new start no screen showed all its values in the places of the form.

"Cloud typist" is the driver of commit 56cb0092 with two records. We ran this check with the later commit 8e68e3f8, on the same four maps:

- `alankar` needs one word of the shop on the way to a record. An AI agent gave it. AA and ZZ stood in the name, and the way to the record looks for that name.
- `own-club`: the driver refuses, because one key of the map would go in without a look at the screen.
- `own-boats`: the driver stops at a help line that the map does not know.

## What a person gives

- How the program starts, and its letter table.
- The keys to the form.
- Sometimes: the keys that show a saved record, an answer to a question of the program, or the layout of a file that is not dBase.

The report says under `given` which keys and answers it got, and if it got a layout.

The report names one question at a time. Give the answer with the next run: `--answer "<question>=<answer>"`. Only the yes or no for a key is asked during the run, at the terminal.

| Question | Answer |
|---|---|
| A question of the program, also on the way to the form | The letter or the word that goes in |
| Which key saves the record? | Keys, like `F10` or `Down Enter` |
| Where does the program keep a box? | The name of the column, or `nowhere` |
| Which letters does the shop use? | A table, like `860` |
| Which keys show a saved record? | The same as `--show` |
| Which of these keys may the learner press? | A yes or no for each key, at the terminal, during the run. That also holds for the letter of an answer |

In the runs that we list, an AI agent of ours gave the keys to each form and answered these questions. No person did. To answer them yourself, start the command at the top of this page in a terminal.

Some programs ask for a name before they show a record. Then `--show` names the box: `@last_name` types what the saved record holds in the box `last_name`. When that value fills its place, the program goes on by itself, and an `Enter` after it stays out.

## The steps

1. Two copies go to the form and do nothing there. The keys that were given for the way go in, each after its yes. What moves in the form moves by itself.
2. Copies walk from box to box with invented values. A list over the form does not come into the map.
3. One ending in each copy. An ending counts only when one new living row is in the file.
4. One key less in each copy, until the record does not land any more. Two copies must agree before a key goes.
5. Each copy tries to change one box. This shows which column belongs to the box. Sometimes only one column holds its value, and then that is the proof.
6. Letters: only a letter that was typed, shown and stored may be typed for a person later. A letter that a box changes is left out, and the others get another try.
7. A new start of the program. The helper tries ways to the saved record, until the last screen of one shows every value in its place. It types the value that names the record where the program asks for it. Or a person gives the keys with `--show`.
8. Ten more records go in with the finished draft, each into a fresh copy. The helper counts them, and keeps the last screen after one more new start of each.

The record needs one column that names it, and a box of the form has to fill that column. Some programs count their records in a column that no box fills. The learner knows one pattern of that: two or more old rows, all with a whole number there, and the new row has the highest one plus one. Then there is no form. Another way to count is not seen. An empty form can show the next number before anything is saved, so that number on the screen proves nothing.

A draft is written when steps 1 to 7 came to their end. What happens with the ten records does not change that.

## What the helper says at the end

It hands over a draft and plain numbers. It has no word for "right", "finished" or "good enough":

- How many of the ten records it typed to the end.
- How many of them it found in the file afterwards.
- That nobody has checked the map.

**"Found" means the bytes.** The file holds exactly one living row more, every old row has the same bytes as before, and in the column of every box stand exactly the bytes of the typed value, with the fill behind or before it. Nothing is folded: another accent, another capital or another fill counts as not found. For each kind of column the helper knows one form only. So a program that stores a number with zeros in front, where the helper expects blanks, counts as not found, also when the record is right.

"Found" does not say more than that:

- It does not say that a column belongs to the right label. A person has to read that.
- It does not look at what the program wrote by itself, like a date, and not at its other files. The report lists the files that changed.
- The ten records are invented by the helper. Real ones can meet rules of the program that these did not.

`looks.txt` holds the last screen after a new start for each record. It is there to look at. The helper says nothing about these screens, and a screen can show a record that nobody asked for.

There is no mark in the map or the report that says "a person checked this", and the helper has no command that could set one. That step belongs to the person alone. Earlier states asked the driver of the cloud to type two records and then called a map usable. That script is gone. Its old trials are [written down](results/cloud-typing.md).

Some things make the map fit the driver better:

- A key can get words to wait for. They come from outside the boxes.
- When the program asks something on one row, the map names that row. It never does so for a window.
- Sometimes one letter in a box opens another window after the save. When other letters arrive whole, the map offers only those, and the report says so. The browser page does not do this.
- A text goes in only when the screen shows where its box ends, and only when the map says the same. When the two do not agree, the run stops and nothing more is typed.

## Keys and questions

All keys go through one function in Rust, on our computer and in the browser page. It does not read words to find out if a key is dangerous, because nobody can read every screen right. It has a short list of what may go in without a question:

- The arrows and Tab. They move the cursor.
- The letters of a value that the learner made up, each one inside a box that is proven at that moment.

Every other key needs a yes for exactly this key on exactly this screen. That holds for the keys that a person gave in advance with `--start`, `--menu` and `--show`, for the first letter of a text that a person gave (the rest of it goes in only while the same place takes it), for Enter, Backspace and End in a box, for the key that saves, and for the letter of an answer. The question shows the screen, and what the learner does right now. When a word like "delete" stands on it, the question says so louder, and the word decides nothing.

- One question can name several keys of one screen. Each gets its own yes or no. Nobody can say yes to all at once.
- A yes holds for one key, on one screen, at one step, in one run. The steps are the way to the form, the form, the save, the leaving after it, and a look at a saved record. The look at the empty form belongs to the way to the form. Right before the key goes in, the whole screen and the step are compared again. Another letter, another colour or another place of the cursor makes it another screen, and then the learner asks again. That counts for the colour of the open box too.
- An answer names only the letter for one question. It does not allow the key. The same words can ask about another thing when a line above them changes, so the letter needs its own yes for the whole screen and the step. It does not stand among the keys to the form: each copy reads the question again. The keys that a person gave for the save count at the save and nowhere else.
- To give a key in advance says only which key comes next. It is no yes. The arrows and Tab are the exception: they go in without one, also when they were given in advance.
- Two things do not count: what stands in a proven box, and the digits of a clock that the learner saw going on by itself on this very screen. So one yes for Enter holds in all boxes of a form. A clock without seconds can bring a new question each minute.
- When a window lies over the form, our own letters beside it do not count either. Every cell of the window does.
- The key Delete is never asked about while a box is emptied, because there is another way to do it.
- Before the learner asks, it looks at the screen for a moment. When more than a clock moves there, nobody is asked and the key stays out.

**A free key can save too.** Some programs write a record when the cursor leaves the last box. So the walk and the saving step may change files, and that copy is thrown away after it. In every other step a changed file ends the copy, also when it changed before the first look. Some programs write files at each start. For such a program one more empty visit runs, on the same saved files, and the look may leave only exactly the bytes of that visit. A file that is gone never passes. When such a file is different in each run, the look ends. There are more exceptions. A file counts as the same when it has the bytes of the first look again. A change is seen only when the learner looks at the files, so one that came and went between two looks is missed. And when several empty visits ran, each file is compared with the one visit that fits best.

The yes and the no stand in no file. The next run asks again. Without an answer the learner does not press the key, and the report says which keys are open.

A key that is only a guess comes last. The learner first tries what the program itself showed, one way after the other, so a person is asked less.

On the browser page nobody is asked. It has a fixed list for its one program, and the page shows these keys. Our AI agent looked at each of those screens and allowed them.

A question gets Yes without a person only when its own words are on a short list, like words for saving. That list can be wrong about a program, and then only the copy protects. For words that we do not know, the learner presses nothing. A person must read the whole screen.

Our own values go only into a place that passes these checks. That is what "a proven box" means here, and a place can pass them and still be no box ([see below](#what-the-gate-leaves-out-on-purpose)). The lit line of a menu looks like a box, and one letter there can start "delete all". So the same gate asks for proof before each text:

- The cursor stands in the place, and the learner saw the form open.
- The program did not wait in this place before the form opened, and no words of an earlier screen stand there.
- After a file changed, the place must have been in the form from its first moment.
- When words stand in the place, the cursor must walk inside them. The bar of a menu jumps.
- No words in front of the place ask for a choice, and no question is open. The colour of these words does not matter.

Without proof nothing is sent, and the form ends there.

### One rule for each letter

Each letter goes in only after the whole screen was compared with the one that the gate said yes to: every cell, every colour and the cursor, also where a clock runs. When anything differs, the gate is asked again. After each letter the box must show exactly what was typed so far, as typed or in capitals, or the text stops. The last letter of a full box is the exception: the cursor can already be in the next place. Before each next letter the place under the cursor must also begin and end where it did at the first letter, or the text stops.

- Fill, printed marks and the zeros of a number do not count. An old value may still stand behind the letters.
- A text that a person gave, and a value of the record in a search, can go into a box that is no box of the form. It needs a place whose two ends the screen shows by its colours. Without them only one letter goes in, and then the run stops. So a program that asks for a password in a place without colour stops here.
- Beside the box only a number may change, like a sum that runs along. The digits and marks of a clock may change too. A letter never may.
- Enter and the keys that empty a box follow the same rule.
- A letter that does nothing gets one second try, because a key can be lost. Then the text stops.
- On our computer a key that the program does not take is taken back, counts for nothing, and the run stops. It is not sent again. The page /learn is weaker: it puts the key into the queue of the emulator, and it neither takes a key back nor sees if the program took it.
- A box in `--show` that holds a value of the record needs the same proof, and its two ends.

### The small gap

The emulator is held still while the screen is compared and the key goes into its keyboard buffer. Until the old program takes the key, the emulator runs only in short moments, with a held look between them. We ask for half a millisecond. When the screen changes first, the key is taken back.

One gap stays: within one such moment the program can draw something new and take the key. On a busy computer a moment gets much longer than we ask for: the longest that we measured was 337 milliseconds. Each report holds its longest moment as `longestGapMs`, and [finder.json](results/finder.json) holds it for the last run of each program. We do not claim that the gap is closed.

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

The result is private to the shop. It can hold words from the shop's book, and nobody takes them out. The folder is for one user only. No command of the learner makes anything in it public. What we publish about our own programs, with invented records, we copy by hand. The map and the form are exactly the ones that typed the ten records: they have the same hash.

The learner is made for a copy and for invented data. Its report holds what was found and given, with the words of questions. We do not promise that no private text can get out, so give it only a password that you can throw away.

A text that a person gave to type can be a password. The map holds a name for it, like `{start-1}`. The program that types must put the real text there. That holds for a single letter too.

Two kinds of text are private: every text that a person gave, and every old value of the shop that the learner typed again. The learner looks for them in the report, the logs, the list of keys and the errors, and hides what it finds. In the files of a copy it hides nothing. This is a help and no promise. All of that goes through one place, `learn/out.py`, and a test fails when another file writes or prints by itself. `form.json` and `map.json` may not be changed after the test. So when the same search finds a private text in one of them, or among the fixed words of the form, the learner writes neither.

How much is hidden depends on the length:

- Three letters or more: every word that holds the text, also in capitals or cut off. Inside another word, four letters in a row are enough.
- Two letters: only where they stand as a word of their own.
- One letter: it is not looked for, because the gaps would tell which letter it is. In the list of keys and in the log of the driver it has only its name or the kind of the key. In another place, like a screen that shows it, it can stand open.

It cannot hide a text that the program broke over two lines, or that it changed into something else in another place, for example with a blank between the letters. This fault is known and open. The copies of the program's own files hold what the program saved there. At the terminal the person sees the whole screen. So the folder stays private.

Never write such a text on the command line. Every program on the computer can read it there, and the shell keeps it. Write `ask` in its place:

```
./scripts/learn <program folder> --run "PROGRAM.EXE" --start ask Enter --menu Down Enter --out <private folder>
```

At a terminal the learner then asks for the text, and nothing shows while you type. Without a terminal it reads one line of its standard input for each `ask`, first those of `--start`, then `--menu`, then `--show`. One letter for a menu can stand there itself, like `=3`. A longer text like that is refused.

This holds for the keys. An answer that you give with `--answer` stands on the command line, so it must not be private.

## What it does not do

- It does not find the way through the menus. A person gives it.
- It maps one page. When a form goes on to another page, the map has the first page only.
- A box that shows other words than were typed is left alone. Nobody could see later what was typed there.
- It does not check indexes, counters and other files of the program. It lists them.
- It compares the places of a saved record with each other. When the program shows the whole record some lines higher or lower, that passes.
- It wants all values of a record on one screen after a new start, in the places of the form. When a program shows them on two screens or in other places, the learner writes no form.
- It does not make up the layout of a file that is not dBase.
- The page /learn needs much memory in WebKit, the engine of Safari. In two whole runs on our computer the page grew to 3.3 and 3.6 GB. In our automatic tests a WebKit page closed by itself more than once: cause not found. So the page starts no run where the browser knows only a finger, and says that this part needs a computer ([below](#the-memory-of-the-page)).

### What can still fool it

We know these ways and do not close them. A person who checks the map has to look for them:

- The arrows and Tab go in without a yes. A program can do more with them than move a cursor.
- The way to a saved record is chosen because its last screen shows all values. A program that always opens its newest record, or a screen that kept our words, looks the same. So the map can hold a wrong way to a record.
- The gate takes a place for a box by its colours and its cursor. When the program splits a box with a line in the same colour, that is not seen.
- On the page /learn the keys go into a queue. The program can draw something new before it takes the key.

And one way in which it says no too often: a program that stores a value in another form than the one that the helper knows gets "not found" for a record that is right.

## The memory of the page

Measured once on January 1, 2027, on a laptop with 48 GB, on the built page: one worker with one copy of the program, started and ended 30 times, one after the other. The numbers are the memory of the process of the page, in MB.

| Engine | At the start | After 3 | Highest | After 30 |
|---|---|---|---|---|
| WebKit, a new worker each time | 230 | 1,206 | 1,365 | 1,357 |
| Chromium, a new worker each time | 174 | 497 | 502 | 355 |
| WebKit, one worker used again | not noted | 1,266 | 3,220 | 3,220 |

- In WebKit the memory goes up to about 1.3 GB with the first few copies and then stays there. Ended workers do not add to it each time. Eight seconds after the last one it was still 1,357 MB.
- One worker that is used again is worse: about 70 MB more with each copy.
- The page runs two to six copies at once, and that is how it gets to more than 3 GB. We found no small way out, so a phone should not start it.
- What the page checks is the pointer and not the memory. Before each start it asks the browser for two things: is there a finger (`any-pointer: coarse`), and is there anything finer, like a mouse, a touchpad or a pen (`any-pointer: fine`). Only a finger: nothing starts. When that answer changes, the page follows it: a mouse that comes starts a run, and a mouse that goes ends it. A laptop with a touch screen and a mouse works.
- So a tablet with a mouse and a phone with a pen do start, and they can run out of memory. We have not tried any of this on a real iPhone or iPad.

## Two programs of our own

`learn/own/club.asm` is a small old-style program with made-up members. `learn/own/boats.asm` is a second one, with ordinary things that a careful gate can take for a danger. `python3 -B learn/own/own.py club <folder outside the repo>` builds the first and runs the learner on it, and `boats` does the same with the second. They are for work on the learner and say nothing about a real program.
