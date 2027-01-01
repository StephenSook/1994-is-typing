# The contract between backend and frontend

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

No version of the contract is released yet, so it stays at 1 until the first release, whatever changes here.

The types live in `packages/contract/src/index.ts`, with run-time checks. The same types in Rust live in `packages/contract/rust/`. Both read the same example files in `packages/contract/recorded/`.

Task 1 writes `packages/contract/src/index.ts`, with zod checks at run time, and the same types in Rust with shared example files. Recorded events for tests live in `packages/contract/recorded/`. Before any builder starts, lane 1 publishes every shared type with an example value: `Rows`, `BoxAt`, `ScreenError`, `Folder`, `FileError`, `SideChanges`, `Diff`, `BookSource`, `BadByte`, `BadLetter` (lane 3 writes them); `Job`, `Phase`, `Key`, `Mode`, `ScreenEvidence`, `FormMap` with typed fields (lane 4); `GrayImage` as width, height and 8-bit pixels (lane 9). CI compiles one small user of each. For each kind of box there is one example of what was typed, shown, stored and read back, and the small mask language is written down there.

## Rules around it

- First visit: the page calls the database function `open_guest_shop()`. It is the only call that works with no credential at all. It makes one private guest shop and returns its number and a private guest credential. Every later guest call carries that credential and works when Amplify sign-in is down. A shop number alone opens nothing. The credential travels as the argument `guest_credential` in the body of a POST, never in an address (settled in Task 2e). It opens one shop only and ends with its session. Then `POST /door`. The same guest gets the same shop and machine after a reload. Two different guests never share either.
- A second phone of the same visitor joins with a QR invitation: one use, valid 5 minutes, makes its own session, never shows the first credential. The first visitor can end it.
- Answers of `/door` (`DoorAnswer`): 200 `aws` or `old_pc`; 202 `starting` (says if the database or the machine is waking) or `wait`; 503 `practice` (guest); 426 `old_app`; 401 no session and no credential; 410 the shop has ended; 429 too many. A shop that does not exist and a shop that is not yours get the same 410, so nobody can find out which shops there are. No call answers 404.
- `POST /cut` gives back a number. `GET /cut/<number>` on the Gatekeeper answers asked, stopped, starting, ready or failed, and only to the visitor who asked for the cut. It does not need the machine's own connection. Only its "stopped" plays the power-cut sound. Only the visitor's own guest machine can be cut.
- **Reading the live line.** A message with a bad part is not thrown away in silence, because what stands on the screen could then stay wrong.
  - A picture of the shop is read entry by entry. An entry whose body or receipt does not fit becomes "could not tell" at once, also if it was Saved before. Its neighbours count as normal. The same holds for a message about one entry.
  - If the frame itself cannot be read (no JSON, too large, an unknown kind, a bad shop, fence or `seq`, an entry without a readable number), every positive word on the screen goes back to "checking again" at once, and the client asks for a new picture.
  - The next good picture with the same or a higher `stateVersion` of that entry counts again. An older one does not.
  - A readable message about another shop or from an older fence changes nothing.
- Machine ports: 8080 live socket, 9000 AWS hooks (never in a visitor's key).
- **Still there (measured in 2b).** AWS cuts a socket after 60 silent seconds and gives no closing code. While the page is on the screen it sends `here` every 20 seconds, and the machine answers `here` with the next `seq`. The page treats 45 seconds without any message as a lost machine. A hidden page sends nothing and does not connect again by itself, so the machine may sleep.
- **Before it goes, the machine says so.** On `suspend` and on `terminate` it sends its last `power` event and closes every socket itself. AWS would keep a dead socket open for 60 more seconds.
- A saved receipt proves what happened at its own revision. It does not prove that the record is still in today's book; only the record itself in `records` at `headRev` does that, because a later change at the desk can remove it.

## Units and starting points

One meaning for each, so two builders cannot read them in two ways.

| Thing | Meaning |
|---|---|
| `cursor`, `BoxRule.at`, `maskedCells`, `expectTitle`, `ScreenError` places | row first, then column, both from 0. A length is in cells |
| `RowChange.rowNumber` | place of the row in the file, from 1, as dBase counts |
| `at` in `bytes`, `Diff.side`, `FileError`, `FixedColumn` | bytes from 0, from the start of the file (for a column: of its record) |
| `at` in `BadByte` and `BadLetter` | place in the value, from 0: bytes for the first, letters for the second |
| `queuePosition` | 0 is next |
| `RecordRow.rev` | 0 for a starting record. Its `rowVersion` starts at 1 |
| `ms`, `endsAt`, `until` | milliseconds; times are UTC in ISO 8601 with a `Z` |
| `century.from` | the first year of the hundred years that two digits can mean. `from: 1930` reads 29 as 2029 and 30 as 1930 |
| `provenLetters` | a plain list of letters. No ranges |
| `Vals` | text exactly as approved. An empty box is `""` and is never left out |
| `sha` of a book | SHA-256 over every file, sorted by its name in capitals: length of the name, name, length of the bytes, bytes. Lengths are 8 bytes, little end first |
| `DoorAnswer.url` | complete, with its port. `port` only says which port the key opens |
| `jobId` and all other names of a thing | lower-case UUIDs: `8-4-4-4-12` hex letters, version 1 to 8, variant 8, 9, a or b. All zeros and all f are refused. `(shop_id, id)` is the key of a job |
| counters, versions, revisions, places, sizes | whole numbers from 0 (or from 1, where the type says so) to 2147483647 |
| a field that is optional | it is left out. `null` is refused, except where the type says "or null" |
| the length of a text | Unicode code points, as `char_length` in the database counts them |
| a moment | `2027-01-08T20:15:00Z`: with seconds, at most 9 decimals, always `Z`, and a day that exists |

`packages/contract/recorded/odd.json` holds the odd cases of these rules. All four readers run it: TypeScript, Rust, Swift and Kotlin.

## What was asked, shown and found

`values` in a job are what the person approved after every rule of the box: capitals, letters, the box's pattern, the old decimal mark. `asked` in the receipt is the same text. `screenReadback` is what the screen showed after opening the record again, with the box's `readBack` rule taken off (`trimmed`: without the fill; `masked`: without the pattern). How the two are taken off stands below. It must equal `asked`, except for fields named in `notSeenOnScreen`. `found` and its bytes come from the file and must equal `asked` in every field.

### One rule for the fill and one for the pattern

Every client takes these off in the same way before it compares `shown` with `asked`. Nothing else may differ. The file holds the value itself, so `found` and `asked` are compared letter by letter.

- **Fill.** Only the space (U+0020). At the end of any box, and in a number box also in front. A tab, a line end or a hard space is a letter like any other. A box with `readBack: same` keeps its spaces.
- **Pattern.** Only in a box with `readBack: masked`. Walk over the mask and the shown text together, place by place: 9, A and X take one letter each, and any other sign of the mask is skipped only when the same sign stands at that place. In a number box the walk goes from the right. A sign at another place is one of the letters, so the texts differ. Then the fill at the end goes once more, because an empty box shows its pattern with spaces in it.
- **Zeros.** In a number box, zeros in front of a digit do not count.

### Who sends what in a new record

| Box | Who fills it | In the call of `add_job` |
|---|---|---|
| a box that the person sees | the person | always there. An empty box is `""` |
| the key, when `rowKey.picked` is true (SCCV: `code`) | the program, or the driver for it: the highest number plus 1 | never there |
| a box with a `fixed` value (SCCV: `group`, N) | the database, from the form, when it takes the job | never there. A call that holds one is refused |

- So the stored `request` is what the client sent plus the fixed boxes, and the machine and the checker see every box but the picked key. The check "the same number with a different body" compares what the client sent, before the fixed boxes go in.
- An edit holds only the boxes that change, and never the key or a fixed box.
- The form tells all of this to a client: `file` (the file that its save writes), `rowKey` (the box with the key, and if the program picks it) and `fixed` on a box.

### The key of a record in a receipt

`ReceiptView` names its record in `changedRowKey`, and its file in `file`. A client says Saved only when all of this is true. The client compares with the whole job that it sent, not only with the values.

- **Always:** `file` is the file of the form.
- **An add with a picked key:** the key box is in `fields`, without `asked`, with `shown` and `found`. Both are the same plain whole number: digits only, no zero in front, not 0, no longer than `maxBytes` of the box. It equals `changedRowKey`. `notSeenOnScreen` is never allowed here, and a receipt with `hidden: true` has to hold it too. A receipt in which it is missing, empty or in words proves nothing.
- **Where the server finds it:** the checker names it in the three row keys of its draft and in none of the lists (`asked`, `screenReadback`, `found` and the bytes), because nobody asked for it. For the view, `shown` is `screenRowKey` and `found` is `fileRowKey`. When the form has no box for the key (`rowKey` without `box`, Camera 3), `changedRowKey` alone names the record. Real drafts of five programs are in `packages/contract/recorded/drafts.json`.
- **An add with a key that the person typed:** `changedRowKey` is that value.
- **An edit:** `changedRowKey` is `editsRow.key` of the job, always. If the key box is in `fields` too, its `shown` and `found` are that key.
- **A fixed box:** in an add its `asked`, `shown` and `found` are the fixed value.
- **Any other box that the client did not send** is no part of an add, and the receipt proves nothing.

## Who may do what

The database refuses everything that is not in this table, whatever the page shows.

| Function or message | Owner | Staff | Guest, in their own guest shop |
|---|---|---|---|
| `add_job` (only `add` and `edit`; other kinds have their own function) | yes | yes, never with a field that is hidden from staff. The fixed boxes come from the form, so they are no reason to refuse | yes |
| `read_job`, `find_records` | yes | yes, without hidden fields | yes |
| `keep_mine` | yes | their own job | yes |
| `take_keyboard`, then `press` and `give_keyboard` | yes | only if no field is hidden from staff | yes |
| `preview_undo`, `request_undo` | yes | their own job | yes |
| `restore_copy`, `pause_line`, `resume_line` | yes | no | yes |
| import, download, learn, invite | yes | no | learn and invite only |
| `POST /cut` | no | no | yes |

- **The preview of an undo takes a moment.** The first `preview_undo` answers `null`, because a machine has to make the preview. The phone then rings `/wake` without a job number, and asks again every 2 seconds with the head that it knows by then. It rings again every 10 seconds while the answer is still `null`. After 2 minutes it stops and says that nothing was changed. A new tap goes on with the same preview, as long as that one counts.
- A refusal is a 409 whose `details` holds one word. `only_an_add`, `not_saved`, `changed_later` and `cannot_rebuild`: the phone says that this entry cannot be undone. `book_moved`: it asks again with the new head, inside the same 2 minutes. Undo is only offered on an entry that was added.

- The screen and the bytes show every field. So the door gives a page `sees: no_screen` when a field is hidden from its role, and the machine sends that page no `screen` and no `bytes`. The page shows the steps in words.
- `open_guest_shop` has a limit for all visitors together and one for each address, because it works with no credential.
- `publish` refuses when the receipt's `jobId`, `kind`, `parentRev` or `sha` is not the one it was called with, when `asked` is not the job's own `values`, or when the checker's row is for another request, map or parent.
- A job made before a change of place never runs after it: `place_version` is compared at intake, at claim and at publish.
- Every receipt in a job event, a snapshot or an answer must match that job on both `jobId` and `kind`.

## Proof for an undo

An undo job carries `targetJobId`, `expectedHead` and `previewId`, and never changes. The checker reads the stored preview and the saved add itself, in the same shop. It refuses when target, head or approval do not agree, and it takes the key of the row from the full receipt of the add.

The preview that a person sees has no hash. It is bound to the revision of the book (`expectedHead`) and to the row that goes (`gone`). The database keeps the hash of the trial book for itself, in `previews.sha`.

The checker reads the parent book and the new book on its own. Its input has no preview, so `publish` compares the hash that it found with `previews.sha` and refuses another one. Only the added row may be gone, no later job may have touched it, and every later row must be there with the same values. Only then it writes `goneRowKey` and `laterJobsSame: true`.

The view of an undo receipt carries `targetJobId`, `goneRowKey`, `rowsBefore`, `rowsAfter` and `laterJobsSame: true`. The database takes the target from the job and the counts from the row in `checks`. A client says Undone about its own wish only when all of them fit: the target is the entry that the person took back, `goneRowKey` is the key of the row in the preview that the person said yes to, and `rowsAfter` is `rowsBefore` minus 1. The state `undone` of an entry is the word of the database, and a restore gives it too. It needs no receipt of its own.

## Choosing a shop

Every function takes `shop_id`. Our clients always send it, also for somebody with one shop.

The server accepts a call without it when the person is in one shop only, and means that shop. Somebody who is in two shops or more must send it: without it the answer is a 409 with `which_shop` in `details`, and nothing is done. For `add_job` the shop in the job counts when `shop_id` is left out, and a job of another shop than `shop_id` is refused.

- This was already so for `take_keyboard`, `restore_copy`, `preview_undo`, `pause_line` and `resume_line`.
- **New since Dec 31:** the same rule holds for `read_job`, `keep_mine`, `request_undo`, `add_job` and `find_records`.
- Only `open_guest_shop` and the joining of a shop have none, because there is no shop yet. Every call checks the right in that shop.

Every function that gives back a job gives a `JobAnswer`: the job as in a snapshot, with its `shopId`. A client refuses the answer when that is another shop, just as it refuses another `id` or `kind`.

- `read_job` answers `null` when this shop has no such number. Then the client may send the job again.
- A shop that has ended answers 410. The client keeps the job. A shop that does not exist or is not yours gives the same 410. There is no 404.

## Two phones, one draft

`add_job` with a draft that is already accepted makes no second job. It answers with the accepted job, and its `id` can be the one that the other phone made. The answer carries `draftId`.

The client takes that `id` as the one of its own entry when `draftId` is the draft that it sent, and `shopId` and `kind` fit too. From then on it asks about that `id`, and the number that it made itself is never used again. Without a fitting `draftId` an answer with another `id` says nothing about the entry. `read_job` with the number of the second phone answers `null`, so the second phone sends again and gets the accepted job.

## New since Dec 31

What the server side has to do or to know, the most important first.

1. **The key that the program picks.** `add_job` comes without it (SCCV: `code`). The view of the receipt must hold the key box in `fields`, without `asked`, with `shown` and `found`, and `changedRowKey` with the same number. Without it no client says Saved. The checker's draft has the number only in its row keys: `shown` is `screenRowKey`, `found` is `fileRowKey`.
2. **Fixed boxes.** `add_job` comes without `group`. The database writes the `fixed` value from the form into the stored request before the job gets its place in line, and the receipt carries the box with `asked`, `shown` and `found`. A call that holds one is refused.
3. **Empty boxes.** An add holds every other box of the form, an empty one as `""`. A box that is missing is a reason to refuse. An empty box is in the receipt too, with empty texts.
4. **Every answer with a job is a `JobAnswer`:** the job with its `shopId`. Clients refuse an answer without it.
5. **Two phones, one draft.** `add_job` with a draft that is already accepted answers with the accepted job and with `draftId`. Its `id` can be another one than the call had.
6. **The receipt view of an undo** holds `targetJobId`, `goneRowKey`, `rowsBefore`, `rowsAfter` and `laterJobsSame: true`. Without them no client says Undone.
7. **What the checker needs again for an undo.** Its answer to an add has `otherRows` and `grew`. The server keeps both with the check, and gives them back in the input for the undo as `undoes.otherRows` and `undoes.grew`. Without `otherRows` the checker lets no row go out of a table that the map does not describe, and without `grew` no file that it cannot read gets shorter.
8. **`machineDays {start, end}`** is the day of the old computer's own clock at the start and at the end of the typing. The machine that typed sends the two days with the files. The server keeps them with the attempt and passes them to the checker as they are, and never fills them in from another clock. Point 37 of DATABASE.md in `lane/fixcheck` says more.
9. **The list of the files of a program.** This comes with `lane/fixcheck` and is not on main yet. The input of the checker has an optional field `files`: the list of the files of the program with one role each (table, memo, index, counter, words, kept), in the form of `programs/<id>/files.json`; for the records of a book the same list goes beside `map` as `bookFiles`. The checker has the lists of our five programs inside and refuses a list that is handed in for one of them; for a learned program the list must be there, and without it the answer is the refusal `map` about `files`.
10. **The form for a client** holds `file`, `rowKey` and, on a box, `fixed`.
11. **`shop_id` in `read_job`, `keep_mine`, `request_undo`, `add_job` and `find_records`,** optional as in the five functions that had it. Calls of today keep working. Somebody in two shops who leaves it out gets `which_shop`.
12. **No 404.** A shop that does not exist, is not yours or has ended answers 410. `read_job` answers `null` for a number that the shop does not have.
13. **Undo rights.** Staff may take back their own adds, a guest the ones of the own guest shop, the owner all.
14. **No hash in the preview.** `UndoPreview` needs none. It is bound to `expectedHead` and the row in `gone`, and no client gets a hash. The input of the checker has no preview either, so `publish` has to compare the hash that the checker found with `previews.sha`, which stays inside the database.
15. **Numbers and texts.** Counters, versions and revisions go to 2147483647. An optional field is left out and never `null`. Lengths count code points. `packages/contract/recorded/odd.json` has the odd cases.
16. **No pages in a list.** A message is never larger than 1 MB, so a picture holds the open jobs and the newest settled ones.
