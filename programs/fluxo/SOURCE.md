# Fluxo de Caixa, a cash book from Brazil

- **Year:** 1999. The README of its repo says "desenvolvi ainda na faculdade em meados de 1999". Three source files carry a day: 02/03/99, 04/03/99 and 16/03/99. The `.EXE` has no date that we could find. Some of the data files beside it were last changed in 2019, so we cannot see on which day the `.EXE` itself was built.
- **Makers:** Joacir published it. Two source files name other people as author: `FUNCOES.PRG` names Lurdinha (for another program, a library system, 21/08/98) and `CADHIS.PRG` names Laercio.
- **From:** https://github.com/joacir/fluxo-caixa-clipper/tree/9d8bb98616cae70bcfe52441fdb9ce927132cf17
- **Licence:** Apache-2.0. The file is `LICENSE` at the top of that repo, and here beside this page.

| Question | Answer |
|---|---|
| May we share it? | Yes, with the licence text. |
| May we host it? | Yes. |
| May we send it to a browser? | Yes, with a link to the licence. |
| May we show it in a film? | Yes. |
| What credit? | Its name, its makers, the link above and "Apache-2.0". |

## What is not clear

- The licence is the standard text. Its line for the owner's name and year was never filled in, and there is no NOTICE file.
- We cannot see whether the two other people named in the source agreed.
- The `.EXE` also holds the run-time parts of the Clipper compiler, as every Clipper program does. The repo says nothing about them.

## What is here

- `files/FCAIXA.EXE` is the program as it came, not changed.
- `source/` holds the 18 source files as they came.
- `book/` is a clean starting book. No table of the original is in it, except the list of three kinds of printer. The program made its own empty tables and lists, and 22 invented accounts were typed in through its own form. Nobody from the original data is left: `_tools/check_book.py`, test `no_original_name_remains`.
- The original also has a file `JOGOS.DAT` that looks like a game score with a name. We left it out.
- `found.json`, `map.json`, `corrections.json` and `FILES.sha256`: the raw map, the corrected one, each correction, and all hashes.

## What the driver must know

- **Table 850.** Our other two programs from Brazil use table 860. Proof and records: `docs/spikes/w5.md`.
- **Letters.** a to z become capitals. Letters with accents stay as typed, so a small ç stays small. The form takes capitals only.
- **Dates** have four digits for the year, day first.
- **Money** is typed as 1234,56 and shown as 1.234,56. The file holds 1234.56.
- **A full box** moves on by itself, except in the very first record.
- **The first account** of an empty book is always number 1, "Conta do Caixa". The program makes it.
- **A number that exists** shows that account instead of an empty form. For a new account that is a refusal.
- **The file is written** when the form is left, so leave it before the file check.
- **F6** deletes. Utilitários, Organização packs the tables. Never press them.
- `IMPRESS.DBF` has a broken third row since we got it. Our reader refuses that file. The program does not mind, and the accounts do not use it.
