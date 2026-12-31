# Alankar Travels, a taxi office's program from Chennai

- **Year:** 1995. `MAIN.PRG` line 108, shown when the program ends: "(c) 1995, T.N.C.Venkata Rangan."
- **Maker:** T.N.C. Venkata Rangan.
- **From:** https://github.com/venkatarangan/alankar/tree/57929a57a8bfb776d28bad8cfb59bacf8a81f981
- **Licence:** MIT, "Copyright (c) 2024 venkatarangan thirumalai": https://github.com/venkatarangan/alankar/blob/57929a57a8bfb776d28bad8cfb59bacf8a81f981/LICENSE

| Question | Answer |
|---|---|
| May we share it? | Yes, with the licence text. |
| May we host it? | Yes. |
| May we send it to a browser? | Yes, with the licence text. |
| May we show it in a film? | Yes. |
| What credit? | The copyright line above and the link. |

## What is here

- `files/ALANKAR.EXE` is the program as it came, not changed.
- `files/FARES.TXT` and `files/FORMAT.TXT` have the same words as in the repo, with CR LF at the end of each line. GitHub's copy has LF only, and then the program finds no fares and stops with "Bound error: array access" when a trip is saved.
- `book/` is a clean starting book. The program made its own empty tables, `HEADER.TXT` is an invented letterhead, and 22 invented addresses were typed in through its own form. Test `no_original_name_remains`.
- `found.json`, `map.json`, `corrections.json` and `FILES.sha256`: the raw map, the corrected one, each correction, and all hashes.

## What the driver must know

- The main menu goes back to its first line after every visit.
- A missing table brings a box "is not found" with [Ok]. Press Enter, and the program makes the table.
- Leave the form with Esc before you read the file. The address book writes the new row only then.
- The address book has no dates. The trip sheet fills in today with the right century. A typed 27 becomes 1927.
- Opening the bill register writes the whole bill to `TEMP.PRN` by itself, without a printer. That is the bill we show.
- The bill has the fixed words "for ALANKAR TRAVELS".
- It cannot delete an address.
