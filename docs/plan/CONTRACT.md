# The contract between backend and frontend

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

No version of the contract is released yet, so it stays at 1 until the first release, whatever changes here.

**Read this first.** The text below is the rule, and the server is built by it. Our apps on `main` still follow the text of Dec 30: they refuse some of these answers as unknown until the branch `lane/rules` lands. The table under "New since Dec 31" says for each point if the apps on `main` follow it. Do not build the old form for them.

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
  - After an entry that nobody could read, the next good word with the same or a higher `stateVersion` counts again. An older one does not count, and it does not end the waiting for a good one.
  - **One version has one content.** The content of an entry is everything that this client may see of it: `state`, `reason` and the whole receipt with `hidden`. So the server raises `stateVersion` with each change of any of these, also when only the rights of a person change and a field comes or goes. Two different readable contents under one `stateVersion` prove nothing, whichever came first: the entry becomes "could not tell" and stays so until a higher version comes. This also holds for the same entry twice in one picture. Only `queuePosition` of a waiting entry may move without a new version, and there the newest message counts.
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
| counters, versions, revisions, places, sizes | whole numbers from 0 (or from 1, where the type says so) to 2147483647, written with digits only: `8`, never `8.0`, `8e0`, `08` or `"8"` |
| the key of a field | `[a-z][A-Za-z0-9_]*`, at most 80 letters. The names of columns in a file are no such keys |
| the JSON of an answer | the server builds it from `jsonb`, so no key comes twice and every number and word is plain JSON. The clients do not look for a key that comes twice: this is a promise of the server |
| the size of a message | at most 1,048,576 bytes, counted in UTF-8 and not in letters |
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
| a box that is hidden from the role of the sender | the database: it writes `""` into the stored request | never there. A call that holds one is refused |
| a box with a `fixed` value (SCCV: `group`, N) | the database, from the form, when it takes the job | never there. A call that holds one is refused |

- So the stored `request` is what the client sent plus the fixed and the hidden boxes, and the machine and the checker see every box but the picked key. The check "the same number with a different body" compares what the client sent, before the database adds anything.
- An edit holds only the boxes that change, and never the key or a fixed box.
- The form tells all of this to a client: `file` (the file that its save writes), `rowKey` (the box with the key, and if the program picks it) and `fixed` on a box.

### The key of a record in a receipt

`ReceiptView` names its record in `changedRowKey`, and its file in `file`. A client says Saved only when all of this is true. It measures every receipt against the form. When it sent the job itself, it compares with the whole job too, not only with the values.

- **Always:** `file` is the file of the form. So `file` is required in the view of an add, an edit and an undo.
- **Every box of an add is there:** each box of the form stands in `fields`, or its key stands in `hidden`. An edit has at least one box that is not the key. This holds also on a phone that did not send the job. An add with only the key proves nothing.
- **`hidden` says which boxes are hidden:** it is a list of keys, `[]` when nothing is hidden. A key may stand there only when the form names a role in `hiddenFor` of that box. Such a box is not in `fields` at all. A box that is missing and not in this list makes the receipt prove nothing, and so does a key in the list that no role is kept from, like `group`. What the person sent from this very phone is never hidden from them.
- **An add with a picked key:** the key box is in `fields`, without `asked`, with `shown` and `found`. Both are the same plain whole number: digits only, no zero in front, not 0, no longer than `maxBytes` of the box. It equals `changedRowKey`. `notSeenOnScreen` is never allowed here, and the key is never hidden. A receipt in which it is missing, empty or in words proves nothing.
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

- **The preview of an undo takes a moment.** The first `preview_undo` answers `{ "state": "pending" }`, because a machine has to make the preview. It is never `null`. When the preview is there, the answer is the `UndoPreview` itself, without `state`. The phone then rings `/wake` without a job number, and asks again every 2 seconds with the head that it knows by then. It rings again every 10 seconds while the answer is still `pending`. After 2 minutes it stops and says that nothing was changed. A new tap goes on with the same preview, as long as that one counts.
- A refusal is a 409 whose `details` holds one word. `only_an_add`, `not_saved`, `changed_later` and `cannot_rebuild`: the phone says that this entry cannot be undone. `book_moved`: it asks again with the new head, inside the same 2 minutes. Undo is only offered on an entry that was added.

- The screen and the bytes show every field. So the door gives a page `sees: no_screen` when a field is hidden from its role, and the machine sends that page no `screen` and no `bytes`. The page shows the steps in words.
- `open_guest_shop` has a limit for all visitors together and one for each address, because it works with no credential.
- `publish` refuses when the receipt's `jobId`, `kind`, `parentRev` or `sha` is not the one it was called with, when `asked` is not the job's own `values`, or when the checker's row is for another request, map or parent.
- A job made before a change of place never runs after it: `place_version` is compared at intake, at claim and at publish.
- Every receipt in a job event, a snapshot or an answer must match that job on both `jobId` and `kind`.

## Proof for an undo

An undo job carries `targetJobId`, `expectedHead` and `previewId`, and never changes.

### The preview

`UndoPreview` is `{previewId, targetJobId, expectedHead, gone, laterJobs, endsAt}`. `gone` holds exactly one record: the one that the add made and that goes now.

| Field of `gone[0]` | Value |
|---|---|
| `file` | the file of the form |
| `rowNumber`, `key` | its place and its key in the book of `expectedHead` |
| `before` | its values, by the keys of the form as in a job, without the boxes that this person may not see |
| `after` | always `null`, because the record goes. An empty list, a second record or an `after` with values is no preview |
| `beforeBytes`, `afterBytes` | `null`. The person needs no bytes |

The preview has no hash. For the person it is bound to the revision of the book (`expectedHead`) and to the record in `gone`. The database keeps the hash of the trial book for itself, in `previews.sha`.

### Who checks what

One owner for each check, so nobody counts on the other:

| Check | Owner |
|---|---|
| The target is a saved add of this shop, the person may take it back, the head and the preview are still good | the database, at `preview_undo`, at `request_undo` and again in `publish` |
| The books: only the record of that add is gone, nobody touched it since, every other record is the same | the checker. It knows nothing of previews and gets none |
| The book is the one that the person said yes to: the hash that the checker found equals `previews.sha` | `publish`, in its own transaction, before the head moves |

### What the server gives the checker for an undo

Nothing of this comes from the machine, except the new book, its draft and its days. The example: the add found the head at 7 and made revision 8. The head is 10 now, and nobody touched the record.

| What | Where it comes from | Example |
|---|---|---|
| `job` | the stored request of the undo | `kind: "undo"`, `expectedHead: 10` |
| `map`, `fields` | the map and the boxes of the form of the add | `customer` of SCCV |
| `parentRev`, `parentSha`, and the files of the parent | the head now. It equals `expectedHead` | 10, the files of revision 10 |
| the files of the new book, `draft` | from the machine that made the undo on a side copy | |
| the files of the target | the whole book as the add left it: the stored copy of `targetRev` | the files of revision 8, and not of 7 or 10 |
| `targetRev` | the revision that the add made. It is `undoes.receipt.parentRev` plus 1 | 8 |
| `undoes.receipt` | the full receipt of the add, as the checker accepted it: without `shopId` and without `rev`, which the database added later | `parentRev: 7`, its `sha` is the hash of revision 8 |
| `undoes.rowVersion` | the version that the record got from the add: `copy_records` at revision 8 | 1 |
| `rowVersion` | the version of the record now: `records`. If it is another one, the answer is the refusal `conflict` | 1 |
| `undoes.otherRows`, `undoes.grew` | the answer of the checker to the add, kept in `checks` | file name and SHA-256 of the row, file name and bytes: `{"OTHER.DBF": "9f2c..."}`, `{"NOTES.DBT": 512}`. `{}` when there was nothing |
| `machineDays` | the two days of the machine that made the undo, kept with this attempt | `{"start":"20270105","end":"20270105"}` |

- If `otherRows` or `grew` of the add is missing, leave it out. An undo that needs it is refused. Never fill in a guess.
- `goneRowKey` and `laterJobsSame: true` are in the draft of the machine. They count only after the checker accepted that draft.

### The receipt that a person sees

Besides `jobId`, `place`, `kind`, `rev`, `device` and `ms`, which every view has, the view of an undo receipt carries these. All are required:

| Field | Where the server takes it from |
|---|---|
| `file` | `file` in the full receipt of the add. The draft of an undo has no file |
| `targetJobId` | the undo job |
| `goneRowKey`, `laterJobsSame: true` | the draft that the checker accepted |
| `rowsBefore`, `rowsAfter` | `diff` in `checks`. `rowsAfter` is `rowsBefore` minus 1 |
| `fields`, `hidden` | `[]` and `[]` |

A client says Undone about its own wish only when all of them fit: the target is the entry that the person took back, `file` is the file of the form, `goneRowKey` is the key in the preview that the person said yes to, and one row less. The state `undone` of an entry is the word of the database, and a restore gives it too. It needs no receipt of its own.

The view of a **restore** receipt carries `sameAsRev`: the revision whose copy the book is now equal to. A client says Restored only when it is the revision that the person chose.

## Choosing a shop

Every function takes `shop_id`. Our clients always send it, also for somebody with one shop.

The server accepts a call without it when the person is in one shop only, and means that shop. Somebody who is in two shops or more must send it: without it the answer is a 409 with `which_shop` in `details`, and nothing is done. This is so for `add_job` too: the `shopId` inside the job does not count as the answer to "which shop". A job whose `shopId` is another one than `shop_id`, or than the one shop of the person, is refused.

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

What the server side has to do, the most important first. **Apps on `main`:** "no" means that the apps on `main` do not read it yet, and `lane/rules` brings it. "-" means that no app sees it.

| # | What | What to do | Apps on `main` |
|---|---|---|---|
| 1 | **The key that the program picks** (SCCV: `code`) | `add_job` comes without it. Put the key box into `fields` of the view, without `asked`, with `shown` from `screenRowKey` and `found` from `fileRowKey`, and the same number into `changedRowKey` | no |
| 2 | **Fixed boxes** (SCCV: `group`, N) | `add_job` comes without them, and a call that holds one is refused. Write the `fixed` value of the form into the stored request before the job gets its place in line. The receipt carries the box with `asked`, `shown` and `found` | no |
| 3 | **Empty boxes** | Refuse an add in which another box is missing that the sender may see. An empty box is `""`, in the request and in the receipt | no |
| 4 | **Every answer with a job is a `JobAnswer`** | Give the job with its `shopId` | no |
| 5 | **One version, one content** | Raise `stateVersion` with each change of what a client may see of a job, rights included | no |
| 6 | **The input for an undo** | Give the checker everything in the table under "Proof for an undo". Keep `otherRows` and `grew` of each answer in `checks` | - |
| 7 | **The hash of the preview** | Compare the hash that the checker found with `previews.sha` inside `publish`. The checker gets no preview, and no client gets a hash | - |
| 8 | **The view of an undo** | `file`, `targetJobId`, `goneRowKey`, `rowsBefore`, `rowsAfter` and `laterJobsSame: true`, all required | no |
| 9 | **The preview of an undo** | `{ "state": "pending" }` while it is made, never `null`. Then `gone` with exactly one record, its values in `before` and `after: null` | no |
| 10 | **`hidden` is a list** | The keys of the boxes that you took out for this role, `[]` for none. Before it was true or false | no |
| 11 | **The view of a restore** | Add `sameAsRev` | no |
| 12 | **Two phones, one draft** | `add_job` with a draft that is already accepted answers with the accepted job and with `draftId`. Its `id` can be another one than the call had | no |
| 13 | **`machineDays {start, end}`** | Take the two days from the machine that typed, keep them with the attempt and pass them on as they are. Never fill them in from another clock. Point 37 of `DATABASE.md` says more | - |
| 14 | **`shop_id`** in `read_job`, `keep_mine`, `request_undo`, `add_job` and `find_records` | Optional, as in the five functions that had it. Somebody in two shops who leaves it out gets 409 `which_shop`, also in `add_job` | they send it only in `find_records` |
| 15 | **No 404** | 410 for a shop that does not exist, is not yours or has ended. `read_job` answers `null` for a number that the shop does not have | yes |
| 16 | **Undo rights** | Staff may take back their own adds, a guest the ones of the own guest shop, the owner all | the server decides it alone |
| 17 | **The form for a client** | Add `file`, `rowKey` and, on a box, `fixed` | no |
| 18 | **Numbers, keys and texts** | Whole numbers to 2147483647 without point or exponent, keys of fields as `[a-z][A-Za-z0-9_]*`, an optional field left out and never `null`, lengths in code points, answers from `jsonb` | in part |
| 19 | **No pages in a list** | A message has at most 1,048,576 bytes in UTF-8. A picture holds the open jobs and the newest settled ones | yes, but two of the three count letters |

### What the checker will say or ask for soon

These come with `lane/fixcheck`. **They are not on `main` yet** and may still change in review.

| Field | What it is | What to do |
|---|---|---|
| the refusal code `index` | `{code: "index", about: <file name>, why}`, and `why` begins with "cannot say". The checker cannot say whether this index is right: nobody can read its rule, or nobody has seen what the program makes of a letter in its key. It can come for every kind but a restore, and for the list of records | The same as with every refusal: publish nothing, the head stays. Do not show it as damage, because it proves none. Do not try again, the same book gives the same answer |
| `repaired` | a list of file names, like `["CVICLI1.NTX"]`, at the top of the answer beside `otherRows`. Only from a visit at the desk, left out when empty. This index was broken before the visit and is proven now | Keep it in `checks` and show it to the person |
| `changedNotRead` | a list of file names, like `["IMPRESS.DBF"]`, in the same place. Only from a visit at the desk, left out when empty. This file changed, and nobody has read all of it | Keep it in `checks` and show it to the person |
| `files`, `bookFiles` | the input gets an optional field `files`: the list of the files of the program with one role each (table, memo, index, counter, words, kept), in the form of `programs/<id>/files.json`. For the records of a book the same list goes beside `map` as `bookFiles` | Nothing for our five programs: the checker has their lists inside and refuses one that is handed in. For a learned program the list must be there, or the answer is the refusal `map` about `files` |
| the refusal code `undo` | also for an undo that a later job made impossible to do exactly. `why` sends the person to the program at the shop | The same as with every refusal |
