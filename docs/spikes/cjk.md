# W7. A Japanese DOS screen, one test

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
