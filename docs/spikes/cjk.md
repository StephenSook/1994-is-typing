# W7. A Japanese DOS screen, one test

**PASS, for one text editor.** A real Japanese DOS program from 1989-93 ran in DOSBox-X. We read a Japanese line from the old machine's memory, typed `能登表具店` through the keyboard, and found its ten bytes in the file that the program saved. Two starts out of two on an ARM machine, and two out of two with the emulator's x86-64 build. Measured on December 31, 2026, in a container with no network on an M5 Mac.

**No real old Japanese shop program was tested.** We found none with an open licence in a short search. Chinese and Korean were not tried. The product cannot do any of this: it uses another emulator.

**The honest sentence for the page:** "Japanese, Chinese and Korean programs are not supported yet. In one test we read and typed Japanese in a 1993 text editor, in a different emulator. We have not tried a shop's program."

## Against the list below

| Number | Result | |
|---|---|---|
| 1 | **Yes** | `顧客名　十日町ソース店　ｶﾅ　電話 03`, from C400:0000, the place that DOS/V named |
| 2 | **Yes** | Before the file was opened the line was not there |
| 3 | **Yes** | Ten codes went through the keyboard ring: F194 F05C F193 F06F F195 F05C F18B F0EF F193 F058 |
| 4 | **Yes** | `一行目能登表具店` read back from the same memory |
| 5 | **Yes, with a note** | `94 5C 93 6F 95 5C 8B EF 93 58` stands once, in the right place, and all other bytes are as before. See the end mark below |
| 6 | **Yes** | 4 of 4 fresh starts, in two builds of the emulator |
| 7 | **Yes, half of it is weak** | No typing: the test says no. Japanese mode off: it says no too, but only because our reader does not read that kind of screen. See below |

Two things were set after a first look, and they matter for the word "exact":
- **The end mark.** VZ Editor adds one byte, 1A, at the end of a file that has none. That is its own habit. The counted file starts with that byte, as this program's own files do. With a file without it, 1 of the 5 checks says no in both builds: 64 bytes, 63 wanted.
- **The small arrow.** The program draws an arrow, 1B, behind the end of each line. We take it off before we compare.

## The program

VZ Editor 1.60, file `VZIBMJ.COM`, "Copyright (C) 1989-93 by c.mos". Its own machine check, `VZSEL.COM`, calls our machine "DOS/V".

- From https://github.com/vcraftjp/VZEditor/tree/ec50deca7b3735427ca029045885e325ec1a8368
- Licence, BSD 3-Clause: "Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met". "Copyright (c) 2024, vcraftjp". https://github.com/vcraftjp/VZEditor/blob/ec50deca7b3735427ca029045885e325ec1a8368/LICENSE
- SHA-256 of `VZIBMJ.COM`: `d76ec12d59ee97c0431dde73f8512cda144e28ffaa85f7cd468060167df4eb07`
- It is not in this repo. It ran only in the container.

The search for a shop program: twelve searches on GitHub and two on the web, in Japanese and English. They gave games, emulators, tools and this editor. That is a short search, not proof that there is none.

## How it works

- **Reading.** In DOS/V mode the emulator draws letters as a picture, but it also keeps them as two bytes for each cell in normal memory. The old call INT 10h, FE tells where. DOSBox-X has no web address like the emulator we use, so we read its process from outside (`/proc/<id>/mem`).
- **Typing.** `xdotool` gives each letter to the emulator's window on a screen that nobody sees. The emulator turns it into two key codes, F1xx and F0xx. No Japanese input program was loaded.
- **The backslash trap.** 能, 表, 十 and ソ have 5C as their second byte. All came through.

## What went wrong, and what it teaches

- **With the Japanese mode off, the typing and the file were still right,** and the picture showed the Japanese too. Only our reading failed. DOSBox-X keeps the video card's memory (B800) in another place, and our driver does not look there. So a program that writes straight to B800 is unread today.
- **The x86-64 build showed a wrong size and date** for the first file in a folder: 245,759.88 G, year 2098. The ARM build did not. On this Mac the x86-64 build runs through a translator, and we do not know if the translator or the build is the cause. Look at it on a real x86-64 machine before anyone uses DOSBox-X.
- After saving, the program shows the file name as `KYAKU.TXTP`, in both builds. The file on the disk has the right name. We did not look for the reason.

## If we want it one day

1. A second engine behind the machine interface, DOSBox-X, with its own way to read and type. Neither exists there as a web address, so we would write both.
2. Rules for letters that take two cells: a box of 20 holds 10 of them, and a letter must never be cut in half.
3. A real shop program with a licence, and its data file read in table 932.

Only point 1 is touched here, and only as a test. None of it is planned as a product.

## Not tested

- A form with boxes, a menu, a database file, or printing
- Japanese typed in kana and changed to kanji by an input program, as a clerk did it in 1993
- NEC PC-98, the most common Japanese office machine of that time as far as we know. It is another machine with another screen memory
- A real x86-64 machine, and AWS

## Run it again

Put `VZIBMJ.COM`, `VZIBMJ.DEF` and `VZSEL.COM` in one folder outside the repo. Every line of our runs is in `spikes/cjk/results.txt`.

```
docker build -t cjk-dosbox-x spikes/cjk
docker run --rm --init --network none --cpus 2 --memory 2g --cap-drop ALL --security-opt no-new-privileges \
  -v "$PWD/spikes/cjk:/s:ro" -v <that folder>:/vz:ro cjk-dosbox-x python3 /s/run.py /vz type
```

`type` must say PASS. `plain`, `quiet` and `off` must say FAIL.

## Before the run

Written on December 31, 2026, before the emulator or the program was started. The list below is not changed afterwards. What went wrong stands in the results.

**The question.** Can we read one Japanese line from an old machine's memory as real characters, type one Japanese word through that machine, and find the word's bytes in a file?

**The machine.** DOSBox-X in its Japanese DOS/V mode, letter table 932, in a Docker container with no network, 2 CPUs and 2 GB.

**The program.** VZ Editor 1.6, the DOS/V edition, a Japanese text editor from the DOS years. Its owner put it on GitHub under the BSD 3-Clause licence. It is a real old Japanese program. It is **not a shop program**: it has no form and no records.

**The line to read.** It stands in a file that we write in letter table 932 before the start:

`顧客名　十日町ソース店　ｶﾅ　電話 03`

It has double letters, small one-byte kana, a wide space and plain digits. The letters 十 and ソ have 5C as their second byte, which is also the backslash. That is the classic place where programs break Japanese.

**The word to type.** `能登表具店`. Its first and third letters, 能 (94 5C) and 表 (95 5C), have the same trap. The word stands nowhere in the file or on the screen before.

| Number | Must hold |
|---|---|
| 1 | The line is found in the memory of the running machine, in the buffer that DOS/V itself names (INT 10h, function FE), and decodes to exactly the text above. Not read from the file, a picture or a log |
| 2 | The same reading before the file is opened does not find the line |
| 3 | The word goes in as keys, through the keyboard of the machine. Writing it into the screen memory, the program's memory or the file does not count. The results say which way it went in |
| 4 | The word is then read back from the screen memory, exact |
| 5 | The program saves the file itself. The bytes `94 5C 93 6F 95 5C 8B EF 93 58` stand in it once, at the place where they were typed. Every other byte of the file is as before |
| 6 | All of it holds twice, each time from a fresh copy and a fresh start |
| 7 | The check can fail: with no typing it says no, and with the Japanese mode off it says no |

**Pass:** all seven. **Part:** some hold, and the results say which. **Fail:** 1, 3 or 5 does not hold.

A pass here says that the way works for one text editor. It does not say that a Japanese shop program works, and nothing about Chinese or Korean.
