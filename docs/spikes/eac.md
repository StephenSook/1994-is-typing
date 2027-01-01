# What Camera 3 keeps of a name with accents

Camera 3 keeps an index by name in `SOCIOS01.CDX`, made by the rule `EAC(NOME_SOCIO)`. `EAC` is a function of the program itself. This page says only what its bytes show in 37 saves of December 31, 2026. Nobody read the program's code for it.

## What came out

1. **All 26 letters go in as their own byte of code page 860**, at the first place and in the middle. The box, the record shown again and the customer file hold the same byte. None was refused or changed.
2. **The key has the plain letter instead, and keeps small and capital apart.** `Á` (86) becomes `A` (41), `á` (a0) becomes `a` (61).
3. **Each key stands in the index only once.** When the book has JOSE and somebody adds JOSÉ, or the other way round, the second person is in the customer file but gets **no key**: 23 keys for 24 rows. The file `SOCIOS01.CDX` stays as it was. The same happens with the same name twice. The save goes on as always. With `JOSé`, one small letter, it gets a key of its own (`JOSe`).
4. **The name box makes capitals of a to z, but not of letters with accents.** `José` would become `JOSé`.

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

Also seen: `ñ` (a4) and `Ñ` (a5) become `n` and `N`. These stay as they are in the key: `è ì ò ù È Ì Ò Ù ¢ £ ª º ¿ ½ ¼ ¡ « »`, the capitals A to Z, space, comma and `"`. **Not seen:** digits, other signs and the other bytes from 80 on. What the key makes of them is not known.

The signs `'`, `` ` ``, `^` and `~` show nothing until the next letter comes, and then both are one letter. `^u` gives a plain `U`, the code page has no letter for it. A name can hold none of the four signs alone.

## What our side does with them today

Measured with our own code on December 31, 2026, before any change for this.

- **The form** (`check` in `apps/web/src/phone/rules.ts`, with `programs/camera3/form.json`) lets all 26 letters through as they are. It refuses `'`, `` ` ``, `^` and `~`.
- **The key gate** gets its bytes from `encode_proven` with `programs/camera3/map.json`. For all these names that gives exactly the bytes that stand in the customer file (`crates/check/tests/camera3_eac.rs`).
- **Small letters from a to z are a fault in the map.** It says that the name box takes them as typed, and the program makes capitals. Both let `Maria` through. Read in the code and not run: the box then shows something else than what was asked, so the gate stops in the middle of the form and asks a person. The box should say `capitals`, and then `é` would be sent as `É`. Only the name box was tried with small letters here.

## The saves

`crates/check/tests/saves/camera3-eac-*.json`, in the same form as `camera3.json`. Each has the SHA-256 of the whole book before and after, and every byte that changed. The whole books come out of them again:

```sh
python3 spikes/eac/books.py FOLDER     # writes both whole books of each save, after both hashes are right
```

It also prints the name and the key of each save. `camera3-eac.json` lists all saves, with what was typed, what the box showed and the order of the keys. In four saves, `pair-2`, `pair-4`, `pair-5` and `pair-6`, the book before is the one after another save, which `on` names. All others begin with the clean book of `programs/camera3/book`.

## How they were made, and how to make them again

```sh
pnpm exec node spikes/eac/run.mjs control    # one save that we have from the other emulator, once more
pnpm exec node spikes/eac/run.mjs write      # all saves, about 70 seconds each
```

- The unchanged `CAM3.EXE` runs in js-dos in a headless Chromium, on a copy of the book that is thrown away. All people are invented.
- Each letter is put as one byte where the BIOS keeps waiting keys, as in [2a](2a.md). Letters above 126 have no scan code.
- **The control:** the entry of `camera3.json`, made before with DOSBox Staging, comes out with the same book to the byte (`c9c599e0...`).
- **One setting differs from that emulator.** With the maths chip of js-dos the program calls the right tax number 111.222.399-12 wrong. With `set NO87=1`, a name that the program itself looks for, it counts without the chip and takes it. The control was made with this setting.
- The country was not set to Brazil and no Brazilian keyboard was loaded. The control does not show what that would change for a letter with an accent.
