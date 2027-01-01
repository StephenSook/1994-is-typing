# The typist of the cloud and real old programs

The driver that types in our cloud typed one record into a fresh copy of a real program. **This ran on a laptop, a MacBook Pro with an Apple M5 Pro, in the closed container of the learner. It did not run on AWS.** Every key came from the driver. Then the file was read, the program was started again on that file, and the driver looked for the record on the screen.

It does not cover the machine of the cloud, its jobs or its pictures. Each line is one run, on 1 January 2027. All names in the records are invented, and so are the older rows that the screens show.

**Two numbers, for the two maps that the learner made itself:**

- Learned: 2 of 2. For Alankar and the cash register the learner found the whole way to a saved record, and the record passed our proof. A person answered 19 questions about keys for Alankar and 3 for the cash register. Alankar was done before its questions were put together into fewer.
- Usable with the driver of the cloud: 0 of 2. In Alankar the driver saved both records, and found only the one whose name comes first in the alphabet again. In the cash register it stopped in the first box.

| Program | Map | SHA-256 of the map | Record | File | How it ended |
|---|---|---|---|---|---|
| Alankar | [made by the learner](cloud-typing/alankar-learned.json) | `41eeb3274ebd` | AARON TEST SHOP | row 23 | saved, and every box shows it again after a new start |
| Alankar | [made by the learner](cloud-typing/alankar-learned.json) | `41eeb3274ebd` | ZETA TEST SHOP | row 23 | stopped: `Unsure("the record was opened again, and the box 'name' shows something else")` |
| Alankar | [corrected by a person, without the `line` of its save question](cloud-typing/alankar-person.json) | `9a4e4391be1a` | ZETA TEST SHOP | row 23 | saved, and every box shows it again after a new start |
| Camera 3 | [corrected by a person](cloud-typing/camera3-person.json) | `238df97b0866` | SAMPLE, ZELIA MACIEIRA | row 23 | saved, and every box shows it again after a new start |
| Camera 3 | [corrected by a person](cloud-typing/camera3-person.json) | `238df97b0866` | the same, with a wrong tax number | no new row | stopped: `Refuse("CPF Digitado é Inválido !!!                              │")` |
| The cash register | [made by the learner](cloud-typing/cash-register-learned.json) | `e9ee0ec276e7` | stock number 100077 | no new row | stopped: `Unsure("the box 'stock-number' does not show what was typed")` |

All six runs used the same code. Driver: commit `56cb00923147c5662a6c5b063dc8a19c8a34d952` of `crates/driver`. The container, the proof and the reading of the files: commit `e51610d67663ef31baea5912b24994f85c821b20`.

The two learned maps were made earlier on the same day and the same laptop, by a state of the learner between two commits. The map files here are the same bytes.

"Saved" means what our proof says: the record is in the file with every value, the old rows are the same, and it stood on the screen after a new start, where nobody had typed it. The date of the file could not be proven, so the word for it is `savedDateNotProven`.

What these runs show:

- A map that the learner made itself worked with the driver from end to end, on the laptop, in Alankar with the name AARON TEST SHOP. This name comes first in the alphabet.
- With the name ZETA TEST SHOP the same map (`41eeb3274ebd`) saved the record too. But after the new start the program showed another address, because its list is sorted. The driver stopped and did not say "verified". The learner now tests each such map with a name that comes first and one that comes last, and calls this map not ready.
- The map that a person corrected (`9a4e4391be1a`) finds ZETA TEST SHOP, because it asks the program for the name.
- Camera 3 refused a record with a wrong tax number. The driver stopped with the program's own words: "CPF Digitado é Inválido !!!". Nothing was saved.
- The driver cannot type into the cash register yet. While a value goes in, that program draws bars in the free part of the box, and the driver reads them as the value. Nothing was saved. The learner knows this form, so it counts as learned and as not usable with the driver of commit `56cb0092`.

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

In the file: no new row.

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

In the file: no new row.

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
