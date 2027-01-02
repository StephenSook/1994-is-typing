# The typist of the cloud and real old programs

This page is history, in the words of that time. "Learned" on it means that the learner had made a map that did what the rules of that hour asked. Today we call such a map a draft, and a person has to check it before a shop uses it.

The driver that types in our cloud typed one record into a fresh copy of a real program. **This ran on a laptop, a MacBook Pro with an Apple M5 Pro, in the closed container of the learner. It did not run on AWS.** Every key came from the driver. When the driver said that it had saved, the file was read, the program was started again on that file, and the driver looked for the record on the screen. Some runs stopped before that, and the table says so.

It does not cover the machine of the cloud, its jobs or its pictures. Each line is one run, on 1 January 2027. All names in the records are invented, and so are the older rows that the screens show.

**What the trials of three programs say.** Each number is about the maps of that time, and some programs were tried with more than one map. Two maps came from the repo and not from the learner, the table names them:

- For Alankar, the cash register and the car shop the learner made a map, and it passed the proof of that time. The learner of today has no such proof any more. Our AI agent gave the way to each form and answered the questions about keys. No person did that in these runs.
- Usable means that the driver typed two records, and found both again after a new start. In the car shop it did that with a later map, [the last one on this page](#the-map-that-passed-with-two-records). In Alankar it found only one of two with the first map, and both with a map that searches by name, after one text of the shop was filled in. In the cash register it stopped in the first box.

| Program | Map | SHA-256 of the map | Commit of the learner | Record | File | How it ended |
|---|---|---|---|---|---|---|
| Alankar | [made by the learner](cloud-typing/alankar-learned.json) | `41eeb3274ebd` | `e51610d6` | AARON TEST SHOP | row 23 | saved, and every box shows it again after a new start |
| Alankar | [made by the learner](cloud-typing/alankar-learned.json) | `41eeb3274ebd` | `e51610d6` | ZETA TEST SHOP | row 23 | stopped: `Unsure("the record was opened again, and the box 'name' shows something else")` |
| Alankar | [from the repo, not made by the learner, without the `line` of its save question](cloud-typing/alankar-person.json) | `9a4e4391be1a` | `e51610d6` | ZETA TEST SHOP | row 23 | saved, and every box shows it again after a new start |
| Camera 3 | [from the repo, not made by the learner](cloud-typing/camera3-person.json) | `238df97b0866` | `e51610d6` | SAMPLE, ZELIA MACIEIRA | row 23 | saved, and every box shows it again after a new start |
| Camera 3 | [from the repo, not made by the learner](cloud-typing/camera3-person.json) | `238df97b0866` | `e51610d6` | the same, with a wrong tax number | not looked at | stopped: `Refuse("CPF Digitado é Inválido !!!                              │")` |
| The cash register | [made by the learner](cloud-typing/cash-register-learned.json) | `e9ee0ec276e7` | `e51610d6` | stock number 100077 | not looked at | stopped: `Unsure("the box 'stock-number' does not show what was typed")` |
| The car shop | [made by the learner](cloud-typing/sccv-learned.json) | `2e1af3b5727b` | `1a595203` | SAMPLE, MARA LIMA, consortium N | row 23 | saved, and every box shows it again after a new start |
| The car shop | [made by the learner](cloud-typing/sccv-learned.json) | `2e1af3b5727b` | `1a595203` | the same, consortium S | not looked at | stopped: `Unsure("the form did not close after the save key. ┌────────────────C o n s o r c i o s─────────────────────────┐")` |
| Alankar | [made by the learner with the keys for a search by name, and one client code filled in](cloud-typing/alankar-by-name.json) | `cbe1c545cfa1` | `c19de0ee` | AARON TEST SHOP | row 23 | saved, and every box shows it again after a new start |
| Alankar | [made by the learner with the keys for a search by name, and one client code filled in](cloud-typing/alankar-by-name.json) | `cbe1c545cfa1` | `c19de0ee` | ZETA TEST SHOP | row 23 | saved, and every box shows it again after a new start |

Every run used the driver of commit `56cb00923147c5662a6c5b063dc8a19c8a34d952` of `crates/driver`. These are results of the learner at the commits in the table. Its rules got stricter after them, so they prove nothing about a later commit. That commit gives the container, the proof and the reading of the files. The container holds DOSBox Staging 0.83.1 for x86-64, and the laptop has macOS 27.0 on arm64.

"Not looked at" means that the driver stopped and the harness of that commit did not read the files then, so we do not know what stands in them. In the car shop that was after the save key, in the two others before it.

Two maps, one for Alankar and the one for Camera 3, came from the repository, for comparison. The learner made the others earlier on the same day and the same laptop, each with the state that it had at that hour. The map files here are the same bytes.

"Saved" means what our proof says: the record is in the file with every value, the old rows are the same, and it stood on the screen after a new start. The check of that time was weak: it did not look if a value had been typed in another box on the way to the record. The date of the file could not be proven, so the word for it is `savedDateNotProven`.

What these runs show:

- A map that the learner made itself worked with the driver from end to end, on the laptop, in Alankar with the name AARON TEST SHOP.
- With the name ZETA TEST SHOP the same map (`41eeb3274ebd`) wrote the record into the file too. It did not pass: after the new start the program showed another address, so the record was not read back. The driver stopped and did not say "verified". We think that its list is sorted, and we did not look at the list. Since then a script lets the driver itself type two records, one with AA and one with ZZ at the start of one box, and only both together make a map usable.
- The map from the repo (`9a4e4391be1a`) finds ZETA TEST SHOP, because it asks the program for the name.
- Camera 3 refused a record with a wrong tax number. The driver stopped with the program's own words: "CPF Digitado é Inválido !!!". It never came to the save key.
- On January 1, 2027, with the learner of commit `e51610d6`, the driver could not type our stock number into the cash register. While the value goes in, that program draws bars in the free part of the box, and the driver reads them as the value. It never came to the save key. The learner had made a map of this form on that commit, and that map was not usable with the driver of commit `56cb0092`. With the later commit `76469539` the learner made no map of this program any more ([why](../learner.md#the-state-before)).
- In the car shop the learned map (`2e1af3b5727b`) saved a customer and found it again, with N at the question about the consortium. That is one record in one run. It does not say that the map is usable.
- With S the same program opens a second window after the save. The driver stopped there and said so, with the words of that window. The learner of a later commit offered only N for this box.
- In Alankar the fault is in our map and not in the driver. The map says that the form opens on the last record (`openRow`, `by: last`), and it showed another one. In the next trial the learner of commit `c19de0ee` also got the keys for a search by name (`--show`: F7, a client code, then the name), and it made a map with that search. One day later [it made no map of this program any more](../learner.md#the-drafts-of-january-2-2027). With this map (`cbe1c545cfa1`) the driver found both AARON TEST SHOP and ZETA TEST SHOP. The search needs a client code of the shop. That map left the place `{show-8}` open. Our AI agent filled in `MISC` there by hand for these two runs.
- An AI agent of ours gave the keys and the answers in all of these runs. No person did.

## The map that passed with two records

The learner of commit `4c0f6992` made one more map of the car shop, and then a script, `learn/ready.py`, which is no longer in the repo, gave [that map](cloud-typing/sccv-learned-n.json) to the driver. SHA-256 of the file: `75eedccc314fd7da1318806ae9488474167a2f7522aa07616e30916b6bdd819f`

| Record | Saved | Found again after a new start |
|---|---|---|
| the first one | yes | yes |
| the second one | yes | yes |

The two names were not kept, so this page cannot show that one was early in the alphabet and one late. These are two records in one run. They do not say how often the next ones pass, and a shop still needs a person who checks the map.

## Alankar: AARON TEST SHOP

On the laptop, driver `56cb0092`, learner `e51610d6`. Map, SHA-256: `41eeb3274ebdcf2a549d483df484c3ec2dd708fa3f276c414baf705c425c464a`

| Box | Value |
|---|---|
| client-code | MISC |
| name | AARON TEST SHOP |
| address | 12 Example Road |
| place | ADYAR |
| city | CHENNAI |
| pincode | 600020 |
| phone | 044-5550199 |
| fax | 044-5550198 |

Keys: `Down` `Down` `Down` `Down` `Down` `Enter` `Insert` `MISC` `Enter` `Enter` `AARON TEST SHOP` `Enter` `12 Example Road` `Enter` `Enter` `Enter` `ADYAR` `Enter` `CHENNAI` `Enter` `600020` `044-5550199` `Enter` `044-5550198` `Enter` `Enter` `Right` `Enter` **StartChecking** `Esc` **CheckFiles** **Reopen** `Down` `Down` `Down` `Down` `Down` `Enter`

In the file: row 23, and these columns hold the values: ADDRESS1, CITY, CLIENTID, FAX, NAME, PHONE, PINCODE, PLACE.

The proof: `savedDateNotProven`, opened again: yes, files with a date that is not proven: ADDRESS.TRP.

The form when it opened:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           INSERT MODE        │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:                         Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    :                                                    <no tag>    ║▓▓
▓║  Address :                                                                ║▓▓
▓║                                                                           ║▓▓
▓║                                          Place   :                        ║▓▓
▓║  City    :                               Pincode :      0                 ║▓▓
▓║                                                                           ║▓▓
▓║  Phone   :                               Fax :                            ║▓▓
▓║                                                                           ║▓▓
▓║  Description for this address:                                            ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

The screen when the save key went in:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           INSERT MODE        │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:  MISC                   Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    : AARON TEST SHOP                                    <no tag>    ║▓▓
▓║  Address : 12 E- Confirm Changes                                          ║▓▓
▓║                ┌──────────────────────────────────────────┐               ║▓▓
▓║                │ What is Your Choice                      │               ║▓▓
▓║  City    : CHEN│                                          │               ║▓▓
▓║                │                                          │               ║▓▓
▓║  Phone   : 044-│   [Change it]    [Save]    [Cancel]      │               ║▓▓
▓║                └──────────────────────────────────────────┘               ║▓▓
▓║  Description for this address:                                            ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

The screen after the new start:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           VIEW MODE          │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:  MISC                   Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    : AARON TEST SHOP                                    <no tag>    ║▓▓
▓║  Address : 12 Example Road                                                ║▓▓
▓║                                                                           ║▓▓
▓║                                          Place   : ADYAR                  ║▓▓
▓║  City    : CHENNAI                       Pincode : 600020                 ║▓▓
▓║                                                                           ║▓▓
▓║  Phone   : 044-5550199                   Fax :044-5550198                 ║▓▓
▓║                                                                           ║▓▓
▓║  Description for this address:                                            ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

## Alankar: ZETA TEST SHOP

On the laptop, driver `56cb0092`, learner `e51610d6`. Map, SHA-256: `41eeb3274ebdcf2a549d483df484c3ec2dd708fa3f276c414baf705c425c464a`

| Box | Value |
|---|---|
| client-code | MISC |
| name | ZETA TEST SHOP |
| address | 12 Example Road |
| place | ADYAR |
| city | CHENNAI |
| pincode | 600020 |
| phone | 044-5550199 |
| fax | 044-5550198 |

Keys: `Down` `Down` `Down` `Down` `Down` `Enter` `Insert` `MISC` `Enter` `Enter` `ZETA TEST SHOP` `Enter` `12 Example Road` `Enter` `Enter` `Enter` `ADYAR` `Enter` `CHENNAI` `Enter` `600020` `044-5550199` `Enter` `044-5550198` `Enter` `Enter` `Right` `Enter` **StartChecking** `Esc` **CheckFiles** **Reopen** `Down` `Down` `Down` `Down` `Down` `Enter`

In the file: row 23, and these columns hold the values: ADDRESS1, CITY, CLIENTID, FAX, NAME, PHONE, PINCODE, PLACE.

The form when it opened:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           INSERT MODE        │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:                         Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    :                                                    <no tag>    ║▓▓
▓║  Address :                                                                ║▓▓
▓║                                                                           ║▓▓
▓║                                          Place   :                        ║▓▓
▓║  City    :                               Pincode :      0                 ║▓▓
▓║                                                                           ║▓▓
▓║  Phone   :                               Fax :                            ║▓▓
▓║                                                                           ║▓▓
▓║  Description for this address:                                            ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

The screen when the save key went in:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           INSERT MODE        │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:  MISC                   Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    : ZETA TEST SHOP                                     <no tag>    ║▓▓
▓║  Address : 12 E- Confirm Changes                                          ║▓▓
▓║                ┌──────────────────────────────────────────┐               ║▓▓
▓║                │ What is Your Choice                      │               ║▓▓
▓║  City    : CHEN│                                          │               ║▓▓
▓║                │                                          │               ║▓▓
▓║  Phone   : 044-│   [Change it]    [Save]    [Cancel]      │               ║▓▓
▓║                └──────────────────────────────────────────┘               ║▓▓
▓║  Description for this address:                                            ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

The last screen:

```text
┌──────────────────────────────────────────────────────────────────────────────┐
│ Alankar Travels                                           VIEW MODE          │
└──────────────────────────────────────────────────────────────────────────────┘
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓╔═══════════════════════════════╡ Address Book ╞════════════════════════════╗▓▓
▓║  Client Code:  MISC                   Department:                         ║▓▓
▓║                                                                           ║▓▓
▓║  Name    : SAMPLE, ANIL MANGO                                 <no tag>    ║▓▓
▓║  Address : 10 Example Road                                                ║▓▓
▓║            Sample Nagar                                                   ║▓▓
▓║                                          Place   : ADYAR                  ║▓▓
▓║  City    : CHENNAI                       Pincode : 600020                 ║▓▓
▓║                                                                           ║▓▓
▓║  Phone   : 044-5550100                   Fax :                            ║▓▓
▓║                                                                           ║▓▓
▓║  Description for this address: FRIEND                                     ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓║                                                                           ║▓▓
▓╚═══════════════════════════════════════════════════════════════════════════╝▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓
  F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu
```

## Camera 3: the same, with a wrong tax number

On the laptop, driver `56cb0092`, learner `e51610d6`. Map, SHA-256: `238df97b08667d10ef61cd314328fdb3b6732816bc7da362afb1ef79489ba829`

| Box | Value |
|---|---|
| name | SAMPLE, ZELIA MACIEIRA |
| address | RUA DO EXEMPLO, 7 |
| district | CENTRO |
| city | CAMPINAS |
| state | SP |
| postcode | 13010 |
| phone | 5550199 |
| cpf | 11122239963 |
| id | 1099 |
| birthday | 05/06/62 |

Keys: `MASTER` `Right` `Enter` `SAMPLE, ZELIA MACIEIRA` `Enter` `Enter` `RUA DO EXEMPLO, 7` `Enter` `CENTRO` `Enter` `CAMPINAS` `Enter` `SP` `13010` `5550199` `11122239963`

In the file: not looked at.

The form when it opened:

```text
 MC3 Informática      F1-Ajuda  F2-Calculadora  F3-Calendário      Sex 01/01/27
┌──────────────────────────────────────────────────────────────────────────────┐
│████  ACME VIDEO LOCADORA  ████   SISTEMA CAMERA 3   ████ Versão 1.1 1992 ████│
└──────────────────────────────────────────────────────────────────────────────┘
╔══════════════════════════════════════════════════════════════════════════════╗
║ ░░░░░░░░░░░░░░░░░░░░░░   FICHA DE CADASTRO DE SOCIOS   ░░░░░░░░░░░░░░░░░░░░░ ║
╟──────────────────────────────────────────────────────────────────────────────╢
║   NOME  :                                    NUMERO:    23                   ║
║                                                                              ║
║   ENDER.:                                    BAIRRO:                         ║
║                                                                              ║
║   CIDADE:                        ESTADO:     C.E.P.:   .    FONE :   -       ║
║                                                                              ║
║   C.P.F.:    .   .   -    IDENTIDADE:                  DATA NASC.:  /  /     ║
║______________________________________________________________________________║
║                                                                              ║
║          DEPENDENTE Nº 1                           DEPENDENTE Nº 2           ║
║                                                                              ║
║                                                                              ║
║          DEPENDENTE Nº 3                           DEPENDENTE Nº 4           ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
┌──────────────────────────────────────────────────────────────────────────────┐
│ MENSAGEM:                                                                    │
└──────────────────────────────────────────────────────────────────────────────┘
```

The last screen:

```text
 MC3 Informática      F1-Ajuda  F2-Calculadora  F3-Calendário      Sex 01/01/27
┌──────────────────────────────────────────────────────────────────────────────┐
│████  ACME VIDEO LOCADORA  ████   SISTEMA CAMERA 3   ████ Versão 1.1 1992 ████│
└──────────────────────────────────────────────────────────────────────────────┘
╔══════════════════════════════════════════════════════════════════════════════╗
║ ░░░░░░░░░░░░░░░░░░░░░░   FICHA DE CADASTRO DE SOCIOS   ░░░░░░░░░░░░░░░░░░░░░ ║
╟──────────────────────────────────────────────────────────────────────────────╢
║   NOME  : SAMPLE, ZELIA MACIEIRA             NUMERO:    23                   ║
║                                                                              ║
║   ENDER.: RUA DO EXEMPLO, 7                  BAIRRO: CENTRO                  ║
║                                                                              ║
║   CIDADE: CAMPINAS               ESTADO: SP  C.E.P.: 13.010 FONE :555-0199   ║
║                                                                              ║
║   C.P.F.: 111.222.399-63  IDENTIDADE:                  DATA NASC.:  /  /     ║
║______________________________________________________________________________║
║                                                                              ║
║          DEPENDENTE Nº 1                           DEPENDENTE Nº 2           ║
║                                                                              ║
║                                                                              ║
║          DEPENDENTE Nº 3                           DEPENDENTE Nº 4           ║
║                                                                              ║
╚══════════════════════════════════════════════════════════════════════════════╝
┌──────────────────────────────────────────────────────────────────────────────┐
│ MENSAGEM:           CPF Digitado é Inválido !!!                              │
└──────────────────────────────────────────────────────────────────────────────┘
```

## The cash register: stock number 100077

On the laptop, driver `56cb0092`, learner `e51610d6`. Map, SHA-256: `e9ee0ec276e7d09b5b4a3e39d69140aebd6cb7e6ba745b8a81ff3de8a2378557`

| Box | Value |
|---|---|
| stock-number | 100077 |
| description | Red string lights |
| description-2 | 1 |
| r-price | 12.50 |
| s-price | 10.00 |

Keys: `Enter` `Enter` `Enter` `3` `Enter` `2` `Enter` `End` `Down` `100077`

In the file: not looked at.

The form when it opened:

```text
─┤  977├──────┬────────────────────────┬───┬───────┬───────┬─────────┬─┤2000├──┐
 STOCK NUMBER,│      DESCRIPTION       │TAX│R PRICE│S PRICE│CATEGORY │ VENDOR  │
──────────────┼────────────────────────┼───┼───────┼───────┼─────────┼─────────┤
        900022│SAMPLE LAMP SHADE       │ 0 │  30.72│  30.27│PAPER    │         │
▬▬▬▬▬▬▬▬▬▬▬▬▬▬│                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
┌─────────────┴────────────────────────┴───┴───────┴───────┴─────────┴─────────┤
│                                                                              │
│                                                                              │
│                                                                              │
│                                                                              │
└──────────┬─────────┬──────────┬──────────────────────┬───────────┬───────────┘
[F1]=Search│[F3]=Copy│[F4]=Paste│[F5]=Move/Export lines│[F6]=Groups│[F8]=Prices
```

The last screen:

```text
─┤  977├──────┬────────────────────────┬───┬───────┬───────┬─────────┬─┤2000├──┐
 STOCK NUMBER,│      DESCRIPTION       │TAX│R PRICE│S PRICE│CATEGORY │ VENDOR  │
──────────────┼────────────────────────┼───┼───────┼───────┼─────────┼─────────┤
        900022│SAMPLE LAMP SHADE       │ 0 │  30.72│  30.27│PAPER    │         │
▬▬▬▬▬▬▬▬100077│                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
              │                        │ 0 │   0.00│   0.00│GENERAL  │         │
┌─────────────┴────────────────────────┴───┴───────┴───────┴─────────┴─────────┤
│                                                                              │
│                                                                              │
│                                                                              │
│                                                                              │
└──────────┬─────────┬──────────┬──────────────────────┬───────────┬───────────┘
[F1]=Search│[F3]=Copy│[F4]=Paste│[F5]=Move/Export lines│[F6]=Groups│[F8]=Prices
```

## The car shop: SAMPLE, MARA LIMA, consortium N

On the laptop, driver `56cb0092`, learner `1a595203`. Map, SHA-256: `2e1af3b5727b9be199294691604931f333d3cd3ff948a28489607b75d563502f`

| Box | Value |
|---|---|
| codigo | 77 |
| nome | SAMPLE, MARA LIMA |
| endereco | RUA DO EXEMPLO, 7 |
| cidade | RECIFE |
| cep | 50010000 |
| u-f | PE |
| telefone | 08185550199 |
| r-g | 1234567890 |
| cic | 11122239912000 |
| nascimento | 05/06/62 |
| participa-de-consorcio | N |

Keys: `Enter` `77` `Enter` `S` `SAMPLE, MARA LIMA` `Enter` `RUA DO EXEMPLO, 7` `Enter` `RECIFE` `Enter` `50010000` `PE` `08185550199` `1234567890` `11122239912000` `05/06/62` `Enter` `N` `S` **StartChecking** `N` **CheckFiles** **Reopen** `Enter` `77` `Enter`

In the file: row 23, and these columns hold the values: CEPCLI, CICCLI, CIDCLI, CODCLI, CONSOR, ENDCLI, NASCLI, NOMCLI, RGCLI, TELCLI, UFCLI.

The proof: `savedDateNotProven`, opened again: yes, files with a date that is not proven: CVBCLIEN.DBF.

The form when it opened:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│                                                            │
         │Codigo....:     0                                           │
         │Nome......:                                                 │
         │Endereco..:                                                 │
         │Cidade....:                                                 │
         │CEP.......:                                                 │
         │U.F.......:                             Data:               │
         │Telefone..:                                                 │
         │R.G.......:                                                 │
         │CIC.......:                 Participa de Consorcio..:       │
         │Nascimento:                                                 │
         │                                                            │
         └────────────────────────────────────────────────────────────┘


     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:   <Esc>-Retorna <ENTER>-Tabela de Codigos

```

The screen when the save key went in:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│                                                            │
         │Codigo....:    77                                           │
         │Nome......: SAMPLE, MARA LIMA                               │
         │Endereco..: RUA DO EXEMPLO, 7                               │
         │Cidade....: RECIFE                                          │
         │CEP.......: 50010-000                                       │
         │U.F.......: PE                          Data: 01/01/27      │
         │Telefone..: (0818)555-0199                                  │
         │R.G.......: 123.456.789-0                                   │
         │CIC.......: 11122239912-000 Participa de Consorcio..: N     │
         │Nascimento: 05/06/62                                        │
         │                                                            │
         └────────────────────────────────────────────────────────────┘


     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:  Os dados estao corretos  (S/N)?

```

The screen after the new start:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│                                                            │
         │Codigo....:    77                                           │
         │Nome......: SAMPLE, MARA LIMA                               │
         │Endereco..: RUA DO EXEMPLO, 7                               │
         │Cidade....: RECIFE                                          │
         │CEP.......: 50010-000                                       │
         │U.F.......: PE                          Data: 01/01/27      │
         │Telefone..: (0818)555-0199                                  │
         │R.G.......: 123.456.789-0                                   │
         │CIC.......: 11122239912-000 Participa de Consorcio..: N     │
         │Nascimento: 05/06/62                                        │
         │                                                            │
         └────────────────────────────────────────────────────────────┘


     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:Cliente ja cadastrado <A>ltera; <R>etorna; <E>xclui R

```

## The car shop: the same, consortium S

On the laptop, driver `56cb0092`, learner `1a595203`. Map, SHA-256: `2e1af3b5727b9be199294691604931f333d3cd3ff948a28489607b75d563502f`

| Box | Value |
|---|---|
| codigo | 77 |
| nome | SAMPLE, MARA LIMA |
| endereco | RUA DO EXEMPLO, 7 |
| cidade | RECIFE |
| cep | 50010000 |
| u-f | PE |
| telefone | 08185550199 |
| r-g | 1234567890 |
| cic | 11122239912000 |
| nascimento | 05/06/62 |
| participa-de-consorcio | S |

Keys: `Enter` `77` `Enter` `S` `SAMPLE, MARA LIMA` `Enter` `RUA DO EXEMPLO, 7` `Enter` `RECIFE` `Enter` `50010000` `PE` `08185550199` `1234567890` `11122239912000` `05/06/62` `Enter` `S` `S` **StartChecking**

In the file: not looked at.

The form when it opened:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│                                                            │
         │Codigo....:     0                                           │
         │Nome......:                                                 │
         │Endereco..:                                                 │
         │Cidade....:                                                 │
         │CEP.......:                                                 │
         │U.F.......:                             Data:               │
         │Telefone..:                                                 │
         │R.G.......:                                                 │
         │CIC.......:                 Participa de Consorcio..:       │
         │Nascimento:                                                 │
         │                                                            │
         └────────────────────────────────────────────────────────────┘


     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:   <Esc>-Retorna <ENTER>-Tabela de Codigos

```

The screen when the save key went in:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│                                                            │
         │Codigo....:    77                                           │
         │Nome......: SAMPLE, MARA LIMA                               │
         │Endereco..: RUA DO EXEMPLO, 7                               │
         │Cidade....: RECIFE                                          │
         │CEP.......: 50010-000                                       │
         │U.F.......: PE                          Data: 01/01/27      │
         │Telefone..: (0818)555-0199                                  │
         │R.G.......: 123.456.789-0                                   │
         │CIC.......: 11122239912-000 Participa de Consorcio..: S     │
         │Nascimento: 05/06/62                                        │
         │                                                            │
         └────────────────────────────────────────────────────────────┘


     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:  Os dados estao corretos  (S/N)?

```

The last screen:

```text

                S.C.C.V - Controle de Concessionaria Versao 1.0
    Clientes      Funcionários    Fornecedores      Serviços     Estoques
 ┌────────────┐
 │ Manutenção │
 │ Consulta   │
 │ Relató┌───────────────Manutencao    de    Clientes─────────────────┐
 └───────│┌────────────────C o n s o r c i o s─────────────────────────┐
         ││Codigo do Cliente:         77                               │
         ││Nome.............: SAMPLE, MARA LIMA                        │
         ││Codigo do Carro..:     0                                    │
         ││Codigo Do Grupo..:                                          │
         ││Nº de Part.......:                                          │
         ││Valor Da Presta..:                                          │
         ││Nº De Meses......:                                          │
         ││Data.............:                                          │
         ││Numero do Parti..:                                          │
         ││Codigo do func...:                                          │
         ││                                                            │
         └│                                                            │
          └────────────────────────────────────────────────────────────┘

     <F1>-Espaco de Disco         <F2>-Calculadora          <ALT>+<X>-Sair
Mensagens..:       <ESC>-Retorna ; <ENTER>-Tabela de codigos

```
