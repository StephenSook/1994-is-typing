# What Camera 3 keeps of a name with accents and signs

Camera 3 keeps an index by name in `SOCIOS01.CDX`, made by the rule `EAC(NOME_SOCIO)`. `EAC` is a function of the program itself. This page says only what its bytes show in 37 saves of December 31, 2026. Two more, `maria` and `jose`, belong to the small letters below. The saves `sign-...` of January 1, 2027 are for signs, digits and spaces. Nobody read the program's code for it.

## What came out

1. **All 26 letters go in as their own byte of code page 860**, at the first place and in the middle. The box, the record shown again and the customer file hold the same byte. None was refused or changed.
2. **The key has the plain letter instead, and keeps small and capital apart.** `Á` (86) becomes `A` (41), `á` (a0) becomes `a` (61).
3. **Each key stands in the index only once.** When the book has JOSE and somebody adds JOSÉ, or the other way round, the second person is in the customer file but gets **no key**: 23 keys for 24 rows. The file `SOCIOS01.CDX` stays as it was. The same happens with the same name twice. The save goes on as always. With `JOSé`, one small letter, it gets a key of its own (`JOSe`).
4. **The name box makes capitals of a to z, but not of letters with accents.** `José` typed as it is would become `JOSé`.

| Letter | Byte in the file | Byte in the key | With two presses |
|---|---|---|---|
| á Á | a0 86 | 61 a, 41 A | `'a` and its capital |
| à À | 85 91 | 61 a, 41 A | `` `a `` and its capital |
| â Â | 83 8f | 61 a, 41 A | `^a` and its capital |
| ã Ã | 84 8e | 61 a, 41 A | `~a` and its capital |
| é É | 82 90 | 65 e, 45 E | `'e` and its capital |
| ê Ê | 88 89 | 65 e, 45 E | `^e` and its capital |
| í Í | a1 8b | 69 i, 49 I | `'i` and its capital |
| ó Ó | a2 9f | 6f o, 4f O | `'o` and its capital |
| ô Ô | 93 8c | 6f o, 4f O | `^o` and its capital |
| õ Õ | 94 99 | 6f o, 4f O | `~o` and its capital |
| ú Ú | a3 96 | 75 u, 55 U | `'u` and its capital |
| ü Ü | 81 9a | 75 u, 55 U | no: `"` and the letter stay two signs |
| ç Ç | 87 80 | 63 c, 43 C | `'c` and its capital |

Also seen: `ñ` (a4) and `Ñ` (a5) become `n` and `N`. These stay as they are in the key: `è ì ò ù È Ì Ò Ù ¢ £ ª º ¿ ½ ¼ ¡ « »`, the capitals A to Z, space, comma and `"`. **Not seen:** the other bytes from 80 on. What the key makes of them is not known.

The signs `'`, `` ` ``, `^` and `~` show nothing until the next letter comes, and then both are one letter. `^u` gives a plain `U`, the code page has no letter for it. `''` gives one `'`, and so a name can hold that one: see below.

## Signs, digits and spaces

**Each of them has the same byte in the key as in the customer file. None is left out, none becomes a space.** Each was in at least two saves, at two different places (`;` at the same place in both), with the letters around it at their own place in the key.

| Seen | Bytes |
|---|---|
| space, also two in a row, and one or two at the front of a name | 20 |
| `! " # $ % &` | 21 to 26 |
| `'` | 27 |
| `( ) * + , - . /` | 28 to 2f |
| digits 0 to 9 | 30 to 39 |
| `: ; < = > ? @` | 3a to 40 |
| `[ \ ]` and `_` | 5b 5c 5d, 5f |
| `{`, the upright line, `}` | 7b 7c 7d |

- Spaces at the end are not in the key.
- `D'AVILA` cannot be typed like that: the box makes `DÁVILA` (86), and the key has `DAVILA`. With `'` pressed twice the box shows one `'`. Our form refuses the sign.
- `^`, `` ` `` and `~` alone: not tested, refused by the form.
- **Names that differ only in a sign are two names.** `A. SILVA` and `A SILVA`, in both orders, `ANA-MARIA SILVA` and `ANA MARIA SILVA`, and `JOSE A. SILVA` with one and with two spaces: the second one gets its own key each time, 24 keys for 24 rows.

**Alankar and fluxo-caixa change no byte of a name in their index.** Two names each, with `. - ' , / & ( ) [ ]`, a space in front, two in a row, the ten digits and `á à â é ê í ó ô ú ü ç ñ É Ü Ç Ñ`, stand in `ADDRESS.CDX` and `BANCONT.NTX` byte for byte (`spikes/eac/keys.json`). The index that S.C.C.V. and DHPOS write for a new entry is by customer number and by stock number, not by name.

## What our side does with them today

Measured with our own code on December 31, 2026, before any change for this.

- **The form** (`check` in `apps/web/src/phone/rules.ts`, with `programs/camera3/form.json`) lets all 26 letters through as they are. It refuses `'`, `` ` ``, `^` and `~`.
- **The key gate** gets its bytes from `encode_proven` with `programs/camera3/map.json`. For all these names that gives exactly the bytes that stand in the customer file (`crates/check/tests/camera3_eac.rs`).
- **Small letters from a to z were a fault in the map.** It said that the name box takes them as typed, and the program makes capitals. Repaired on January 1, 2027, see below.

## Small letters in every text box of our five programs

January 1, 2027. In each text box without a pattern each letter from a to z and the accented small letters of its code page were typed one by one, read from the screen and wiped again. Then the box got a to z and `é` (82), as far as it is long, the record was saved, and the file was read. A box that the program checks itself (`state`, `stock`) got a right value there, and only the single letters before it. All bytes are in `spikes/eac/boxes.json`.

| Program | a to z become capitals | a to z stay small |
|---|---|---|
| S.C.C.V. | name, address, city, state | |
| Camera 3 | name, city, state, identity card, the four persons | address, part of town |
| Alankar | department, name, part of town, city, what it is | the three address lines, phone, fax |
| fluxo-caixa | account | |
| DHPOS | | description. The stock number takes no letter at all |

**No box of any program changes an accented small letter.** `é` stays 82 everywhere, on the screen and in the file.

**The rule.** The boxes of the middle column say `capitals` in the map and the form. Then our own form makes capitals of the whole value, with accents, and says so before Save: `Maria` goes in as `MARIA` and `José` as `JOSÉ`. Before, 13 boxes of Camera 3 and Alankar said `as_typed`. For a name that is also better for the shop: `JOSé` gets the key `JOSe`, which is not found under `JOSE`, and `JOSÉ` gets `JOSE`.

**What it costs.** Code page 437 of Alankar has no `Á À Â Ê Í Ó Ô Ú` and some others. In its five boxes with capitals the form now refuses a small `á`, `í`, `ó` or `ú`, because its capital cannot be kept, and names the letter. `é`, `ä`, `ö`, `ü`, `ç` and `ñ` have their capitals there.

**Tried through the gate.** `crates/mobile/tests/camera3.rs` lets the phone's gate type `SAMPLE, MARIA` and `SAMPLE, JOSÉ` against the screens of the real program, recorded after each key. All 30 keys are the same and the names are read back. The files hold `4d 41 52 49 41` and `4a 4f 53 90` (`camera3-eac-maria.json`, `camera3-eac-jose.json`). With the old rule the gate typed `Maria`, saw `MARIA` and stopped.

**What this does not show.** Typing into a real old computer is not in the product ([MOBILE](../plan/MOBILE.md)), so no path of it uses this gate. With the real map the gate does not work in Camera 3 either. Three steps of its way back to the record wait for no words, so no session starts. And the word of its danger key, `Exclusões`, stands in the menu in front of the form, so no key goes out. The test puts the words in and takes the danger key out, in its own copy only.

## What comes later: the second of two with one name

Measured on January 1, 2027, from the book in which 23 and 24 are both `SAMPLE, JOSE ABACATE` and only 23 has a key. The steps are typed in Camera 3 itself.

| Step | Keys by name | 24 is found by name |
|---|---|---|
| Before | 23 for 24 rows, 24 has none | No, 23 comes |
| 23 gets another name (Modificações) | 23 for 24 rows: the key of 23 is the new name, **24 still has none** | **No: "Nome Nao Encontrado"** |
| After that, Organizar Arquivos | 24 for 24 rows | Yes |
| Or: 23 is deleted (Exclusões) | 23 for 23 rows: **24 has the key** | Yes |
| After that, Organizar Arquivos | The same | Yes |
| Only Organizar Arquivos, both names as they were | 23 for 24 rows, 24 has none | No, 23 comes |

A deletion takes the row out of the file at once: 24 becomes row 23, and `SOCIOS.DBF` is 300 bytes shorter. By number 24 is in the index all the time.

## The counter of the cash register

`KEYSHOP.POS` holds the same number at 0 and at 627. It is two bytes, the low one first. It is no counter of starts only: each start adds 1, **and each sale adds 1**. The sale page shows the next number.

| Put in before | After each start | |
|---|---|---|
| 254 | 255, 256 (`00 01`), 257, then a start with one sale: 259, then 260 | It carries into 1 and 628, starts and sells |
| 766 (`fe 02`) | 767, 768 (`00 03`), then a start with one sale: 770 | The same when the next byte is not 0 |
| 32766 | **0**, 1 | It begins again |
| 65534 | 0 and 65535, then 1 and 0 | The program never writes such a number itself. The two places then differ |
| 9998 | 9999, then **0 at 0 and 10000 at 627**, and `KEYSHOP.POS` 79 becomes 1; then 1 and 10001 | The number at 0 is the one that is printed, with four digits. It never gets past 9999, so the two places are different from then on |
| 9999 at 0, 1 at 79, 19999 at 627 | 0, **2 at 79**, 20000; then 1, 2, 20001 | 79 counts the rounds of the printed number |
| 2766 at 0, 3 at 79, 32766 at 627 | 2767, 3, **0**; then 2768, 3, 1 | So the number at 627 begins again after 32766. The one at 0 and the round go on |

The first sale also makes `KEYSHOP.HR`, `KEYSHOP.KIT`, `KEYSHOP.KT1` and a folder `FORKED` with a file in it. They stay.

What a sale and the start after it write (`dhpos-runs-sale-of-500-*`, `dhpos-runs-sale-of-2-*`, `dhpos-after-sale-*`):

- **The total** stands in cents at 280 and 316 of `KEYSHOP.POS`, the low byte first. 750.00 is `f8 24 01`, so it has three bytes at least. What comes after the third we did not see.
- **346 and 360** count sales and not pieces: 1 after one sale of two cups, and after one of 500.
- **The stock item** in `KEYSHOP.TBL` holds three numbers of four bytes at 114633: the pieces sold in thousandths, the total in cents, and the stock that is left in thousandths. 4 cups were there. After a sale of 500 the stock says 0.
- **The slip** has the number of pieces and the total in columns that end at the same place for 1.50, 3.00 and 750.00. `NULL1` and `NULL2` get the sum of the cash sales and their number at the next start.
- **A start on the next day** of the old computer changes the same files as one on the same day, and the sums stay. Only the clock on the slip is different.
- **Our entry after a sale** changes the files that it changes without one, and `NULL1` and `NULL2`, which every start after a sale writes.

### The name of the shop on its sign

The name was typed in the register's own setup program, and then the register was started once (`dhpos-name-*.json`). The setup takes up to 26 letters and keeps them at 26 to 51 of `KEYSHOP.POS`. The start writes the sign into `POLE.DAT`: `WELCOME TO` in the first 20 places and the name in the next 20, at their right end.

| Name | On the sign |
|---|---|
| `SAMPLE SHOP MNOPQRST`, 20 letters | all of it |
| `SAMPLE SHOP MNOPQRSTU`, 21 letters | `AMPLE SHOP MNOPQRSTU`: the sign cuts the **front** |
| `SAMPLE SHOP MNOPQRSTUVWXYZ`, 26 letters | ` SHOP MNOPQRSTUVWXYZ`: the last 20, and the first of them is a space |
| ` SAMPLE SHOP B`, a space in front | The setup shows the space while it is typed and then keeps the name without it |

`after.mjs` reads the disk only when two looks two seconds apart are the same. A start and a sale are not the same bytes each time: the clock in `WLSDFKJN.DRY` and `KEYSHOP.HR`, and all of `FORKED/AKLJHN.FGH`.

## The saves

`crates/check/tests/saves/camera3-eac-*.json`, in the same form as `camera3.json`. Each has the SHA-256 of the whole book before and after, and every byte that changed. The whole books come out of them again:

```sh
python3 spikes/eac/books.py FOLDER     # writes both whole books of each save, after both hashes are right
```

`dhpos-runs-*.json`, `dhpos-after-sale-*.json`, `dhpos-name-*.json` and `camera3-same-name-*.json` are steps of the last two parts, made by `spikes/eac/after.mjs`. They are no saves of our form, so they have no `values`. `from` names the step before, `set` the bytes that we put in ourselves, and `sizes` the length of each file that is new or has another length.

It also prints the name and the key of each save. `camera3-eac.json` lists all saves, with what was typed, what the box showed and the order of the keys. In the saves `pair-2`, `pair-4`, `pair-5`, `pair-6`, `sign-pair-2`, `sign-pair-4`, `sign-pair-5` and `sign-pair-6` the book before is the one after another save, which `on` names. All others begin with the clean book of `programs/camera3/book`.

## How they were made, and how to make them again

```sh
pnpm exec node spikes/eac/run.mjs control    # one save that we have from the other emulator, once more
pnpm exec node spikes/eac/run.mjs write      # all saves, about 70 seconds each
pnpm exec node spikes/eac/boxes.mjs          # small letters in every text box of the five programs
pnpm exec node spikes/eac/after.mjs names    # two members with one name, in Camera 3
pnpm exec node spikes/eac/after.mjs runs     # the counter of the cash register
pnpm exec node spikes/eac/after.mjs rounds   # the same after 19999 and after 32766
POSCONFG=FILE pnpm exec node spikes/eac/after.mjs shops    # the name on its sign. The setup program is in the maker's package
pnpm exec node spikes/eac/after.mjs later    # its number 10000, large sales, the next day, and our entry after a sale
pnpm exec node spikes/eac/boxes.mjs keys     # signs, digits and accents in the name index of Alankar and fluxo-caixa
```

- The unchanged `CAM3.EXE` runs in js-dos in a headless Chromium, on a copy of the book that is thrown away. All people are invented.
- Each letter is put as one byte where the BIOS keeps waiting keys, as in [2a](2a.md). Letters above 126 have no scan code.
- **The control:** the entry of `camera3.json`, made before with DOSBox Staging, comes out with the same book to the byte (`c9c599e0...`).
- **One setting differs from that emulator.** With the maths chip of js-dos the program calls the right tax number 111.222.399-12 wrong. With `set NO87=1`, a name that the program itself looks for, it counts without the chip and takes it. The control was made with this setting.
- The country was not set to Brazil and no Brazilian keyboard was loaded. The control does not show what that would change for a letter with an accent.
