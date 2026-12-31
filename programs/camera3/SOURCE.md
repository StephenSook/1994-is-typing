# Camera 3, a video shop's program from Brazil

- **Year:** 1992. The top of its own screen: "Versão 1.1 1992".
- **Maker:** Marcelo Lv Cabral.
- **From:** https://github.com/lvcabral/CAMERA3/tree/5a2e2a90075f7f7306ff1819395f8650e31be0c8
- **Licence:** MIT, "Copyright (c) 1990-2018 Marcelo Lv Cabral": https://github.com/lvcabral/CAMERA3/blob/5a2e2a90075f7f7306ff1819395f8650e31be0c8/LICENSE.TXT

| Question | Answer |
|---|---|
| May we share it? | Yes, with the licence text. |
| May we host it? | Yes. |
| May we send it to a browser? | Yes, with the licence text. |
| May we show it in a film? | Yes. |
| What credit? | The copyright line above and the link. |

## What is here

- `files/` has the program, its help and its picture as they came, not changed. The program names its maker, which is his right.
- `book/` is a clean starting book. The tables of members, films and rentals were emptied, and 22 invented members were typed in through its own form. Its settings, film kinds and prices name nobody and stay. Test `no_original_name_remains`.
- `found.json`, `map.json`, `corrections.json` and `FILES.sha256`: the raw map, the corrected one, each correction, and all hashes.

## What the driver must know

- The password MASTER is printed in the program's own README.
- A moving picture comes first, and it swallows keys. Type the password only when the screen stands still.
- The program gives each new member the next number.
- `'`, `^`, the back quote and `~` wait for the next letter and put an accent on it: D'AVILA becomes DÁVILA. The map does not take these four.
- It checks the last two digits of the tax number (CPF).
- Phone, postcode and tax number are stored with their marks.
- A typed two-digit year is always 19xx, so the birthday box takes 1900 to 1999 only.
- After a rental it says "Prepare a Impressora", and after one key it prints a receipt. Without a printer it says "Sua Impressora Não Está Pronta" and goes on.
