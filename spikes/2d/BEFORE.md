# 2d: what we wrote down before we opened the program

Written 2026-12-31 01:19 EST. When this was written, nobody in this lane had listed, opened, unpacked or searched for the sealed program. The commit time of this file is the proof of the order.

## The question

Does the script that finds a program's boxes and its save step work, without a person's help, on an old DOS program it never saw?

## Hashes (SHA-256)

| What | Hash |
|---|---|
| `learn4.py`, the script under test | `4bf577f30c82f4ec14f2cd984a30c895238e9a92c542084e114d274b7384d915` |
| `learn.py`, imported by it | `9fbf883b7955a4423ee91019c2e2aae25a61d627da5089c38478390ce16bb015` |
| `find7.py`, imported by that | `2c98039937ecd65f45425712faaa769b90913d195bef63adb283daedd33356a0` |
| `lib.py`, the old emulator driver, as it last ran | `22a612c0d5db2f45d17bcbc93afc43d84dc0447b5cfe5147637438818aadb1f0` |
| The sealed folder, one number for all of it | `f3a024506b5841348d126376288f7b80137be114b6f09364555808eca1edce68` |

The last number comes from `spikes/2d/one_number.py`, which prints no file name.

## The evaluation programs

| Program | Seen by the maker of the script? | The form it should give | Start-up keys and menu choice |
|---|---|---|---|
| S.C.C.V., car dealer, Portuguese | Yes | Customers | none; `ENTER` |
| Alankar, taxi office, English | Yes | Address book. Known to fail: 0 of 5 on December 30 | none; `DOWN` five times, `ENTER` |
| Camera 3, video shop, Portuguese | Yes | Members | `WAIT`s for the opening picture, password `MASTER`; `RIGHT`, `ENTER` |
| The sealed one: SIGNA, Italian, swimming meets | No | Not known. See the rule below | Chosen after opening, by the rule below |

What we know of the sealed one: its name, language, subject, licence (CC0) and where it came from. Nothing else.

The first three run on the clean copies in `programs/`, with invented people. The sealed one runs on its folder as it came.

The script learns one form in each run. So the count for each program is one form.

**What the sealed one should have given.** After the first run is stored, walk its menus by hand. A form counts when it has two or more labelled boxes and adds a record to a file. We publish how many such forms there are, how many we tried, and how many the script saved. Forms we did not try stay in the count as not tried.

## What a person may give

The lane's runner (one agent, no other person) chooses these after the opening, and writes them down before the first run:

1. The file that starts the program, its letter table, and settings DOS needs to start it.
2. **Start-up keys:** every key until the program's own main menu stands still. A password or a first question counts here.
3. **One menu choice:** the arrows, letters and Enter that open one item. The script was always given this, also on the first three programs. It has no rule to walk a menu.

The menu choice is made once, from the words in the menu: the first item, in the program's own order, that says it holds or adds people, teams or things. To find it, the runner may look at the start, the main menu and the first screen after the choice. No key is typed inside a form or a list before the first run.

Not allowed, at any time: the key that adds, the order of the boxes, a value for a box, the names of columns, the key that saves, or a rule that works for this one program only.

## The run

- `learn4.py` runs with not one byte changed, once. It makes five fresh copies by itself, one for each last answer (nothing, S, F2, Y, X).
- It was made for an emulator in a browser. Ours is DOSBox Staging in a closed container with no network. A thin wrapper gives the script the same few calls (`Dos`, `key`, `settle`, read a file) on the new emulator. The wrapper holds no rule about forms. It is written, tried on the first three programs and committed **before the seal is opened**.
- Time limit: the script's own 78 seconds for filling, a hard stop at 240 seconds for each copy, and 20 minutes for the whole run. What runs into the limit is a fail.

## Scoring

A record **landed** only when all of this is true:

1. The script itself says SAVED for that copy.
2. Another program, `spikes/2d/look.py`, compares the data files before and after. It finds exactly one new record (one more row, or one empty place filled) that holds at least two of the numbers the script typed, or the only one when the form took only one. Every old record is the same as before, byte for byte.
3. We start the old program again on the saved files and see that record on its own screen.

A copy scores 1 or 0. A program is **saved** when at least one of its five copies scores 1. We publish x of 5 for each program.

## Pass or fail

There are two answers, and both are published:

- **First answer (blind):** did the sealed program get one landed record in the untouched first run? This answer never changes later.
- **Final answer (after repairs):** did a later version, with only general rules added, land one record with start-up keys and one menu choice, and land it again from a second fresh copy in a separate run of the same version?

**2d passes** when the final answer is yes. When only the final answer is yes, we say "failed blind, passed after repairs", because by then the program is no longer unseen. **2d fails** when the final answer is no.

A repair counts as general only if its rule names no word, key order, file or place of this program, and all four programs run again with it. If a repair makes one of the others worse, we say so.

At most 8 repaired versions, each with a number, what changed, and its result. After that the answer is what it is.

A stricter reading, with no menu choice given, is not tested by this and will not be claimed.
