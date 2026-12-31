# D H Cash Register, a shop's cash register from the USA

- **Year:** 2001. Version 1.0 came out in June 2001, written in QuickBASIC 4.5: https://keyhut.com/why.htm. We call it a 2001 program, never a 1994 one. Our copy is version 7.1J, revised 12-31-11.
- **Maker:** Dale Harris, http://keyhut.com
- **From:** the maker's own download, http://keyhut.com/pos.zip. Take the whole package there.
- **Licence:** the maker's own words in `LICENSE`, and his yes to this project in `PERMISSION.md`.

| Question | Answer |
|---|---|
| May we share it? | Yes. "You may give away copies of this software." |
| May we host it? | Yes. The maker said so to this project. |
| May we send it to a browser? | Yes. The maker said so to this project. |
| May we show it in a film? | Yes. |
| What credit? | "D H Cash Register, by Dale Harris", with a link to http://keyhut.com, on every page that shows it. |

**It may never be sold.** "You may NOT receive any compensation of any kind for this software." A paid plan of ours must leave this program out.

## What is here

- `files/` has 14 of the maker's programs, not changed: the register itself and the ones it calls. We left out the setup program, the purchase orders, the theater version and the manual, because pages in them show the maker's private address. We left out the Windows programs because nothing here can run them.
- `book/` is a clean starting book. A new empty register was made with the program's own setup. The maker's sample list of things (712 lines, http://keyhut.com/keyshop.zip) was put in it, and 22 invented things marked SAMPLE were typed in through the program's own stock list. The sample shop's sales files are not used, because they name people. Test `no_original_name_remains` in `_tools/check_dhpos.py`.
- `map.json` was made by hand, because the stock list is a list and not a form. Our finder was not run on it, so there is no `found.json`. `corrections.json` has the five boxes, all by hand.
- `FILES.sha256` has the hash of every file.

## What the driver must know

- **It is not a database file.** `KEYSHOP.TBL` has one first record and then 2,000 places of 120 bytes. A new thing fills a free place, so the file does not grow. `map.json` holds the layout, and each column was proved by typing.
- **It throws keys away** while it draws a page. Wait about one second after a new page.
- **Each Enter writes its box to the file at once.** There is no save question. Esc leaves.
- **Kind of thing** takes the number of the line in the list of kinds, and then shows the word.
- **Quantity on hand** stands on a second page. It is not in our form.
- **Two computers** can type in the same folder at the same time. We tried it, and both things were there and whole.
- **Printing** goes to the file `WLSDFKJN.DRY`, because the setup says FILE:. At the start the program then tells about APRINT6.EXE. Press Enter.
- In File Maintenance, never choose 6 (sets the clock) or 9 (reads an inventory in).
- It shows no dates in the stock list. Receipts have a year with four digits.
