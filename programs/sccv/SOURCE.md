# S.C.C.V., a car dealer's program from Brazil

- **Year:** 1994. Its repo says: "originalmente em CA-Clipper Summer '87 / DOS (1994)". 34 of its source files carry a date in 1994 at the top, such as `DATA: 20/05/94` in `source/CVMTCLI.PRG`. The data files say January 1, 1994 only because we set that date when we built the clean copy.
- **Makers:** the source files name Wilson, Everton, Luiz and Oswaldo. Luiz Carlin published it.
- **From:** https://github.com/lcarlin/SCCV/tree/7f1c3b4315c5f87582260874bcd546c6d806df31/legacy
- **Licence:** GPL-3.0. The file is `LICENSE` at the top of that repo, and here beside this page: https://github.com/lcarlin/SCCV/blob/7f1c3b4315c5f87582260874bcd546c6d806df31/LICENSE. We cannot see whether all four makers agreed to it.

| Question | Answer |
|---|---|
| May we share it? | Yes, under the same licence and with its source. The source is in `source/`. |
| May we host it? | Yes. |
| May we send it to a browser? | Yes. That is sharing, so the page must link to this licence and this source. |
| May we show it in a film? | Yes. |
| What credit? | Its name, its makers, the link above and "GPL-3.0". |

## What is here

- `files/SCCV.EXE` is the program as it came, not changed.
- `source/` holds the 45 source files as they came. GPL-3.0 asks for them beside the program.
- `book/` is a clean starting book. Every table was emptied, the program made its own indexes again, and 22 invented customers were typed in through its own form. Nobody from the original data is left: `_tools/check_book.py`, test `no_original_name_remains`.
- `found.json` is the raw map of our finder, `map.json` the corrected one, `corrections.json` each correction.
- `FILES.sha256` has the hash of every file.

## What the driver must know

- **Dates.** The box "Data" is filled in by the program itself with the right century. Press Enter through it. A typed 27 becomes 1927, also for 00 and 99: a typed year is always 19xx. So the birthday box takes 1900 to 1999 only.
- **Letters.** a to z become capitals. Letters with accents stay as typed.
- **Postcodes** that start with 0 lose the 0, because the column is a number.
- **Marks in the file.** Phone, identity card and tax number are stored with their marks, like "(0019)555-0199".
- **A number that exists** brings "Cliente ja cadastrado". For a new customer that is a refusal. Never press E there, it deletes.
- **Printing** works from Relatorios with our print helper. No save prints. The shop's name on reports is fixed: "FIAT - Fralleti Ltda.".
- Do not leave through Alt+X on a job: it packs the tables and writes every index again.
