# The contract between backend and frontend

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

No version of the contract is released yet, so it stays at 1 until the first release, whatever changes here.

**Read this first.** The text below is the rule, and the server is built by it. Our apps on `main` still follow the text of Dec 30: they refuse some of these answers as unknown until the branch `lane/rules` lands. The tables under "New since Dec 31" say for each point if the apps on `main` follow it. Do not build the old form for them. The types `AddJob`, `ReadJob` and `JobAnswer` and the files `odd.json` and `drafts.json` come with that branch too. Until then the example files show the earlier contract.

The types live in `packages/contract/src/index.ts`, with run-time checks. The same types in Rust live in `packages/contract/rust/`. Both read the same example files in `packages/contract/recorded/`.

Task 1 writes `packages/contract/src/index.ts`, with zod checks at run time, and the same types in Rust with shared example files. Recorded events for tests live in `packages/contract/recorded/`. Before any builder starts, lane 1 publishes every shared type with an example value: `Rows`, `BoxAt`, `ScreenError`, `Folder`, `FileError`, `SideChanges`, `Diff`, `BookSource`, `BadByte`, `BadLetter` (lane 3 writes them); `Job`, `Phase`, `Key`, `Mode`, `ScreenEvidence`, `FormMap` with typed fields (lane 4); `GrayImage` as width, height and 8-bit pixels (lane 9). CI compiles one small user of each. For each kind of box there is one example of what was typed, shown, stored and read back, and the small mask language is written down there.

## Rules around it

- First visit: the page calls the database function `open_guest_shop()`. It is the only call that works with no credential at all. It makes one private guest shop and returns its number and a private guest credential. Every later guest call carries that credential and works when Amplify sign-in is down. A shop number alone opens nothing. The credential travels in the body of a POST, never in an address (settled in Task 2e): as the argument `guest_credential` of a database function, and as the property `guestCredential` at the Gatekeeper (`/door`, `/wake`, `/cut`). It opens one shop only and ends with its session. Then `POST /door`. The same guest gets the same shop and machine after a reload. Two different guests never share either.
- A second phone joins with an invitation: one use, valid 5 minutes, makes its own session, never shows the first credential. The calls around it stand under "Guest shops and joined phones".
- Answers of `/door` (`DoorAnswer`): 200 `aws` or `old_pc` (`aws` says with `sees` if this page may get the old screen); 202 `starting` (says if the database or the machine is waking) or `wait`; 503 `practice` (guest); 426 `old_app`; 401 no session and no credential; 410 the shop has ended; 429 too many. A shop that does not exist and a shop that is not yours get the same 410, so nobody can find out which shops there are. No call answers 404.
- `POST /cut` gives back a number. `GET /cut/<number>` on the Gatekeeper answers asked, stopped, starting, ready or failed, and only to the visitor who asked for the cut. It does not need the machine's own connection. Only its "stopped" plays the power-cut sound. Only the visitor's own guest machine can be cut.
- **A late word can take Saved away, but it can never give it.** All the rules about order below follow from this one sentence. There are four kinds of late words: an answer of the database that was still on its way when another word about the entry came, or that comes after its time limit; a message that comes while the client waits for a picture; a message from a line that is older than the rights that the client knows; and a message or a picture of an older book than an undo or a restore that the client knows. The points below say exactly when.
  - **What a late word does.** When it holds something new, a higher `stateVersion` or another state under the same one, the client keeps that version and that state as known, the receipt and the values of the version before no longer stand beside the entry, and the late word counts as a word about the entry like every other. But it is no proof: the screen says "checking again" until a word that is not late says more, and the client asks with `read_job`. Another state under the same version is a contradiction, as under "One version has one content": there the screen says "could not tell" until a higher version comes that is not late. A late receipt is compared first: when the client has another readable one under the same `stateVersion` and the same `rightsVersion`, that is a contradiction too. Then the receipt, the values and a `null` of a late word are thrown away. A late word that holds nothing new changes nothing on the screen.
  - **Why the version is kept.** The database answers undone 3, and that answer is late. Then the older message "saved 2" arrives on the line. A client that forgot the 3 would say Saved.
  - `ORDERS.md` says how these rules were tried in every order, and what that does not cover.
- **Reading the live line.** A message with a bad part is not thrown away in silence, because what stands on the screen could then stay wrong.
  - A picture of the shop is read entry by entry. An entry whose body or receipt does not fit becomes "could not tell" at once, also if it was Saved before. Its neighbours count as normal. The same holds for a message about one entry.
  - **A picture is one moment.** `headRev`, `jobs`, `paused` and `eventNo` come from one state of the database. After it every later event follows in order, the first one being `eventNo` plus 1.
  - If the frame itself cannot be read (no JSON, too large, an unknown kind, a bad shop, fence or `seq`, an entry without a readable number), every positive word on the screen goes back to "checking again" at once, and the client asks for a new picture. Nobody knows which entry it was about.
  - **When the client cannot know if it missed a word.** That is so after a gap in `seq`, when a live line has ended, when a new one opens, and after a frame that nobody could read. One sentence holds for all four: whenever the client cannot know if it missed a word, that counts as a word about every entry, like a picture, so every answer that is on its way is late. After a gap the screen does what it does after an unreadable frame: every positive word goes back to "checking again" at once, and the client asks for a new picture. When a line has ended, what was said stays until the first picture of the new line. From such a moment until a picture comes that counts, every message of the line is a late word: it gives its version and its state, and it cannot give Saved. An answer to a `read_job` that went out after that moment can.
  - After an entry that nobody could read, the next good word with a higher `stateVersion` counts again, and one with the same `stateVersion` too, unless a state could be read and was another one. An older one does not count, and it does not end the waiting for a good one.
  - **One version has one content.** The content of an entry is its `state`, its `reason` and its receipt. Two receipts are the same when every key has the same value in both. The boxes in `fields` are compared by their key, the names in `hidden` as a set, and the notes in `notInIndex` by file, key and index, so the order says nothing. The server raises `stateVersion` with each change of the job itself. **What can be read of an entry counts, also when its receipt does not:** the client keeps and compares `state` and `stateVersion` even when the receipt is missing, too large or damaged, a different state under the same version is a contradiction until a higher version comes, and only the receipt may become readable again under the same version, when the state is the same. Two different readable contents under one `stateVersion` prove nothing, whichever came first: the entry becomes "could not tell" and stays so until a higher version comes. A rise of `rightsVersion` does not clear it. Two reasons and two receipts are compared only when both were heard under the same `rightsVersion`, and the state is compared across rights too. This also holds for the same entry twice in one picture. Only `queuePosition` of a waiting entry may move without a new version, and there the newest message counts. The highest `stateVersion` that the client heard counts, from a picture, a message or an answer of the database. A picture with an older one takes no newer word away.
  - **When an answer is late.** For each entry the client counts the words about it that it has taken in: every message, answer and picture that names it, also one of which only a part could be read. Every picture, and everything after which the client cannot know if it missed a word, counts for all entries. One word does not count: a late answer that holds nothing new, which means no higher version, no other state, no other receipt and no higher rights. Otherwise two answers could make each other late for ever. For each `read_job` and each `add_job`, the first one and a repeated one, the client remembers this count at the moment when the call goes out, and not before, while it still waits for another call. When the count is another one at the answer, the answer is a late word, whatever it says, also `null`, and the client asks with `read_job` as long as it still needs to know. An answer with a higher `stateVersion` is no exception: a picture does not name every job, so such an answer can still say Saved of an entry that was taken back before that picture. A clear no to the call itself (a bad box, no right, too large) is never late, because it is about the call and not about the state of a job. The server does nothing for this.
  - **One question for each entry at a time.** At most one `read_job` for each entry is on its way. When the client needs a new one in the meantime, it remembers that, and it starts exactly one after the answer, or after the time limit of the call, if it still needs to know then. An answer that comes after the time limit is a late word. The limit stands under "Units and starting points".
  - **When a picture comes.** The machine sends one on a new connection, and one when the client asked for it with `need_snapshot`, and for no other reason. What a client knew of an entry that the picture does not name is no longer said: it keeps the version and the state, and the screen says "checking again". There is one exception, for an entry that is saved, undone or refused. It stays as it is only when the client knows every step of the book from the last picture that counted to this one: the `headRev` of this picture is the one of that picture, or each step in between, one by one and without a hole in the numbers, was brought by the first `saved` of an add or an edit whose own receipt has exactly that `rev`. Everything else ends the exception until the next picture that counts: an `undone`, a `saved` that comes back after `undone`, a saved undo, a restore, a visit at the desk, an import, a receipt that nobody could read, a hole in the numbers, a gap, a frame that nobody could read, and other rights. So it does not matter in which order the server sends the messages of one transaction. An answer of the database is no step, because it has no `headRev`. When the picture has a higher `rightsVersion` than the one under which the receipt came, the version and the state stay known, and the receipt, the values and the reason go until the client gets them under the new rights. The client starts its `read_job` for such an entry after the picture has come. So each picture brings one question, and a question that nothing disturbs ends it.
  - **An undo and a restore say something about other entries.** Of the six kinds of jobs only these two change the state of another entry: an undo takes back its target, and a restore takes back or brings back any number of entries. An add, an edit, a visit at the desk and an import change only their own state. So when the client learns that an undo is saved, that is a word about its target (`targetJobId`) as well: a Saved of the target goes to "checking again" at once, its count goes up, and the client asks. When it learns that a restore is saved, or an undo whose target cannot be read, that is such a word about every entry, and there an Undone goes to "checking again" too. Entries that are not on the screen go back as well, and the client asks for them when they come on the screen, so nobody finds an old Saved in a list that was closed.
    - It does not matter how the client learns it: from a message, from a picture (there for the entries that the picture does not name), or from an answer about the undo or the restore itself, also a late one. It counts once, when the client did not know yet that this job is saved.
    - What the entry is now comes only from its own word. For the same entries a message or a picture with a `headRev` below the `rev` in the receipt of that undo or restore is older than it, so it is a late word. Every message about a job and every picture has a `headRev`, also when the book did not move. One without a readable `headRev` counts as lower. When the client cannot read the `rev`, it takes the `headRev` of the message or the picture that brought it. An answer has none, and then every message and every picture is a late word for such an entry until an answer about the entry itself counts.
    - One word is enough to settle the entry again: an answer to a `read_job` that went out afterwards, or a message or a picture that is not late. So an entry that the undo or the restore did not touch says Saved again after one question, also in a shop where nothing else happens.
  - **A `null` that counts ends the history of its number.** The shop has no such job, so the client forgets the versions and the contradictions of this entry. When it sends the entry again under the same number, the job begins at `stateVersion` 1 and that counts. This `null` is a word too: it raises the count, so the answer to every other call about this entry that is still on its way is late.
  - **`rightsVersion`: what a person may see and do has a number.** Each person has one in each shop. It stands in every picture and in every `JobAnswer`. It goes up when the role of the person changes or when a box becomes hidden from that role or visible to it, and no `stateVersion` moves for that. What the server does then stands in point 67 of `DATABASE.md`. An answer with a lower number than the client has is dropped and what was known stays. A picture with a lower number is a late word as a whole, for every entry that it names. One with the same number or a higher one is no late word, also when it is the first of its line, and it can give Saved. **A higher number always counts, also in a late answer.** Then the client throws the receipt and the values of that answer away, keeps its version and state like those of every late word, and asks again. A client that gets a higher number does this:
    - It drops every view, every value that it had read from the shop, and every answer that is still on its way.
    - It keeps four things of each entry, because they hold no value of a box: the highest `stateVersion`, the `state` that was known, whether two words about that version contradicted each other, and the `rev` of the newest undo or restore that counts for it.
    - It never drops the number of an open request, with its shop and its kind. It asks the shop about that number again. Without it, a save whose answer got lost would be typed a second time.
    - Words that a person typed here and that no shop has taken stay on the phone, but only in boxes that the form of now still has.
    - An earlier Saved of its own entry stays as history, with its time. What the entry is now comes only from a fresh answer.
  - **Messages from an older line.** A `job` message names no rights, so it has those of its line. The client knows the rights of a line by its pictures: the highest number in one of them. Every message from a line whose picture has lower rights than the client knows, and from a line without a picture when the client knows any rights, is a late word. A frame that nobody could read takes Saved away on such a line too. From a line that the client has given up it hears nothing any more: whatever was still on its way there is in the first picture of the new line, or comes after it.
  - **When the client replaces a line because of the rights.** Only when the line's own picture has lower rights than the client knows, or when the client learned higher rights after the line was opened. A line that was opened after that and still waits for its first picture is left alone, and the usual time limit for a line without a picture holds for it. When its first picture then comes with lower rights than the client knows, the client replaces it after the usual growing wait between two tries, never at once. When a later picture of a line has lower rights, the client asks for a new one with `need_snapshot`. So each rise of the rights that a client learns brings at most one new line. The limit and the wait stand under "Units and starting points".
  - **The rights of today decide what leaves the server,** also for the phone that sent the entry.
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
| `RecordRow.rev`, `RecordRow.copy` | the revision that last changed this record, and the `sha` of the book at that revision, not at the head. A starting record has `rev: 0`. `rowVersion` starts at 1 |
| `changedRowKeys` of a visit at the desk and of an import | a list of texts: the keys of the changed records. It may also hold row places of other tables, as digits in a text (`"4"`, never `4`). The same text may stand there more than once, and `rowChanges` of the checker names the file of each |
| `RecordRow.hash`, `seenHash` | point 4 of `DATABASE.md` |
| `ms`, `endsAt`, `until` | milliseconds; times are UTC in ISO 8601 with a `Z` |
| `century.from` | the first year of the hundred years that two digits can mean. `from: 1930` reads 29 as 2029 and 30 as 1930 |
| `provenLetters` | a plain list of letters. No ranges |
| `Vals` | text exactly as approved. An empty box is `""` and is never left out |
| `sha` of a book | SHA-256 over every file, sorted by its name in capitals: length of the name, name, length of the bytes, bytes. Lengths are 8 bytes, little end first |
| `DoorAnswer.url` | complete, as the page opens it. It has no port in it, because the address of the machine answers at the usual one (443). `port` only says which port of the machine the key opens, and no client writes it into the address |
| `jobId` and all other numbers of a shop, a job, a device, a draft, a preview, a cut or a request | lower-case UUIDs: `8-4-4-4-12` hex letters, version 1 to 8, variant 8, 9, a or b. All zeros and all f are refused. `(shop_id, id)` is the key of a job |
| a line without a picture | after 8 seconds without its first picture the client gives the line up. It waits 0.5 seconds before the next try, and twice as long each time, at most 30 seconds. A picture that counts sets the wait back to 0.5 seconds, and one with lower rights than the client knows does not. All three clients have these numbers for every line that fails |
| a `read_job` without an answer | after 25 seconds the client gives the call up. The next try follows the same growing wait as a line: 0.5 seconds, and twice as long each time, at most 30 seconds. An answer that counts sets the wait back. An answer that still comes after the 25 seconds is a late word |
| names that are no UUID | `formId`, `programId` (`sccv`) and the `sessionId` of a visit at the desk (`desk-1`): 1 to 80 letters |
| counters, versions, revisions, places, sizes | whole numbers from 0 (or from 1, where the type says so) to 2147483647, written with digits only: `8`, never `8.0`, `8e0`, `-0`, `08` or `"8"`. Every client looks at the text of the message for this, so it does not matter if its platform shows how a number was written |
| one byte, and a place in a window | a byte is 0 to 255. Rows and columns of the screen are 0 to 255 too. The smaller bounds stand in the types |
| the key of a field | `[a-z][A-Za-z0-9_]*`, at most 80 letters. The names of columns in a file are no such keys |
| the key of every other map, like the name of a column or of a file | 1 to 80 letters, and never `__proto__`, because JavaScript loses such a key |
| an address | `wss://` for the door, `http://` or `https://` for the source of a program, then a letter or a digit, then plain signs without a space |
| the JSON of an answer | the server builds it from `jsonb`, so no key comes twice and every number and word is plain JSON. The clients do not look for a key that comes twice: this is a promise of the server. A request with a key that comes twice is a mistake of its sender: the last one counts, and a reader may also refuse the whole request |
| the size of a message | at most 1,048,576 bytes, counted in UTF-8 and not in letters. This is for every whole answer and every message on the live line, without an exception. `fromText` and `contract::read` refuse a larger one before they read it |
| a job that does not fit | before it sends, the server measures the whole message. When a job with its receipt does not fit, the same message goes out with the same numbers, without the receipt and with `receiptTooLarge: true` at that job. This holds for a `job` message, for one job in a picture and for every answer with a job. The phone then says could not tell, never Saved or Undone. Its `state` and `stateVersion` count all the same: a later word of the same version that has the receipt counts again only when the state is the same, and another state is a contradiction. `receiptTooLarge` is left out everywhere else, and never stands beside a receipt (not on `main` yet) |
| a record that does not fit | only one of the old book can be that large. `find_records` answers 422 with `answer_too_large` when exactly one record matches and it does not fit, whatever the word was. On the live line the machine sends a small `record` message in its place, with `op: "too_large"`, `rev`, `formId`, `key` and `rowVersion`, and the next `seq` as always. The phone stops showing the values that it had of this record. When the key is hidden from this person, no message goes out, because they never saw the record (not on `main` yet) |
| the name of a device | at most 80 code points |
| `reason` | at most 200 code points, in every message, in every answer and in `pause_line` |
| a full line | 60 waiting jobs in one shop. A new one on top is a 429 with `line_is_full`, and the client sends it again later with the same number. The limit is only for new jobs: an active job that goes back to waiting always has its place, so there can be 61. A shop never has more than 61 open jobs, and a picture has room for all of them: an open job (`waiting`, `typing`, `checking`) carries no receipt and no `receiptTooLarge`, whatever the form, and is at most 1,357 bytes, together at most 82,777 bytes. The newest settled ones fill the rest, at most 50 and only as many as fit. `read_job` still knows the others. `LiveEvent` refuses a picture with more than 61 open or more than 50 settled jobs |
| a search that is too wide | `find_records` gives at most 50 records and never a cut list. When more than one matches and they are more than 50 or larger than a message together, the answer is a 422 with `search_too_wide`, and the client asks for a longer word. When the query is then also exactly the key of a record, the answer is that one record instead of the refusal, or `answer_too_large` when it does not fit alone |
| a field that is optional | it is left out. `null` is refused, except where the type says "or null" |
| the length of a text | Unicode code points, as `char_length` in the database counts them |
| a moment | `2027-01-08T20:15:00Z`: with seconds, at most 9 decimals, always `Z`, and a day that exists |

`packages/contract/recorded/odd.json` holds the odd cases of these rules. All four readers run it: TypeScript, Rust, Swift and Kotlin. `recorded/random.json` holds 5,000 messages that a small change made odd, with a yes or a no for each. TypeScript and Rust say the same of all of them. `CutRequest`, `CutAnswer` and `CutStatus` are in TypeScript alone, because only the web page reads them.

### What a state carries

One list for a picture, an answer of the database and a `job` message. `LiveEvent`, `JobAnswer` and `JobInSnapshot` refuse everything else.

| `state` | `queuePosition` | `reason` | `receipt` or `receiptTooLarge: true` |
|---|---|---|---|
| `waiting` | always | may be there, when it came back into the line | never |
| `typing`, `checking` | never | may be there | never |
| `saved` | never | never | exactly one of the two |
| `refused`, `conflict`, `unsure`, `set_aside`, `undone`, `dropped` | never | may be there | at most one of the two |

A `reason` is a part of the content of a version, so it stands in all three or in none of them.

## What was asked, shown and found

`values` in a job are what the person approved after every rule of the box: capitals, letters, the box's pattern, the old decimal mark. `asked` in the receipt is the same text. `screenReadback` is what the screen showed after opening the record again, with the box's `readBack` rule taken off (`trimmed`: without the fill; `masked`: without the pattern). How the two are taken off stands below. It must equal `asked` in every field that it has. **A field that the screen could not show stands in `notSeenOnScreen` and has no value in `screenReadback`.** Every other field has one. A field with both is refused, also when the value is the right one, because nobody can say what was read there. This is one rule for the draft of the machine, for the receipt and for the view, where such a box has `notSeenOnScreen: true` and no `shown`. The exact order of these rules stands under "The key of a record in a receipt". `found` and its bytes come from the file and must equal `asked` in every field.

### One rule for the fill and one for the pattern

Every client takes these off in the same way before it compares `shown` with `asked`. Nothing else may differ. The file holds the value itself, so `found` and `asked` are compared letter by letter.

- **Fill.** Only the space (U+0020). At the end of any box, and in a number box also in front. A tab, a line end or a hard space is a letter like any other. A box with `readBack: same` keeps its spaces.
- **Pattern.** Only in a box with `readBack: masked`. Walk over the mask and the shown text together, place by place: 9, A and X take one letter each, and any other sign of the mask is skipped only when the same sign stands at that place. In a number box the walk goes from the right. A sign at another place is one of the letters, so the texts differ. Then the fill at the end goes once more, because an empty box shows its pattern with spaces in it.
- **Zeros.** In a number box, zeros in front of a digit do not count.

### Who sends what in a new record

| Box | Who fills it | In the call of `add_job` |
|---|---|---|
| a box that the person sees | the person | always there. An empty box is `""` |
| the key, when `rowKey.picked` is true (SCCV: `code`) | the program, or the driver for it: the highest number plus 1. The checker proves that the number is new, fits and is the same everywhere. It does not prove that it is the next one | never there |
| a box that is hidden from the role of the sender | the database: it writes `""` into the stored request | never there. A call that holds one is refused |
| a box with a `fixed` value (SCCV: `group`, N) | the database, from the form, when it takes the job | never there. A call that holds one is refused |

**A box that is fixed and hidden:** fixed wins when the job is stored, so the database writes the fixed value and not `""`, and `hiddenFor` wins when the job is shown, so this person gets its key in `hidden` and no value. The form that a person gets has no `fixed` at a box that is hidden from the role of this person, because the form would tell the value. The box itself stays in it, with its `hiddenFor`.

- So the stored `request` is what the client sent plus the fixed and the hidden boxes, and the machine and the checker see every box but the picked key. The check "the same number with a different body" compares what the client sent, before the database adds anything.
- **All of this is for an add only. An edit is never complete.** It holds at least one box that the sender may change, and never the key, a fixed box or a hidden one. The database fills in nothing. Every box that is not there keeps its value.
- **The same rule for everybody.** `requestProblems` in `packages/contract/src/index.ts` and `Form::request_problems` in Rust say what is wrong with the boxes of a request, for a form and a role. `recorded/intake.json` has the cases. An edit without a box, an add in which a box is missing, and a job of any other kind in `add_job` are refused. A visit at the desk fills no form: the database makes that job in `take_keyboard`.
- The form tells all of this to a client: `file` (the file that its save writes), `rowKey` (the box with the key, and if the program picks it) and `fixed` on a box.
- **`hiddenFor` and the key:** the box that `rowKey` names is hidden from nobody, so its `hiddenFor` is `[]`. Everybody who may see a job sees `changedRowKey`, `goneRowKey` and the `key` in a preview, and they would tell the hidden name. `Form` refuses any other form, in TypeScript and in Rust.

### The key of a record in a receipt

**The order of the rules, in one sentence:** the key box comes first and needs its own evidence, then a fixed box and a box that the database left empty need `asked`, `shown` and `found` there and equal, and only in every other box does `notSeenOnScreen` excuse a `shown` that is missing.

`ReceiptView` names its record in `changedRowKey`, and its file in `file`. A client says Saved only when all of this is true. It measures every receipt against the form and the role of the person who gets it now, not of the one who sent the job. When it sent the job itself, it compares with the whole job too, not only with the values.

- **Always:** everything in the table "What an entry has to show" below is there, and `file` is the file of the form. So `file` is required in the view of an add, an edit and an undo.
- **Every box of an add is there:** each box of the form stands in `fields`, or its key stands in `hidden`. An edit has at least one box that is not the key, or `restricted`. This holds also on a phone that did not send the job. An add with only the key proves nothing.
- **`hidden` says which boxes are hidden:** it is a list of keys, `[]` when nothing is hidden. It holds the boxes that belong to this entry, that the form of this person has too, and whose `hiddenFor` names the role of this person. Such a box is never in `fields`: when one stands there, the receipt proves nothing. The view of an undo has no box at all, so its `fields` and its `hidden` are both `[]`. When you leave a box out of the form that you give to this person, do not name it here either. The receipt proves nothing when a box is missing and not in this list, and also when the list names a box that this role may see: one that is hidden from nobody, like `group`, or only from another role.
- **A box that left the form after the job was sent:** the view does not name it, not in `fields` and not in `hidden`. In an add the client takes the receipt without it. In an edit it is a part that this person cannot see, so `restricted` has to stand there.
- **The role:** a client with a guest credential is a `guest`. No app has a sign-in yet. The call that will give a form to a signed-in person gives the role with it. A client that does not know its role takes every entry in `hidden` for no proof.
- **`restricted: true`** stands in the view of an edit that changed a box which this person may not see, if `hidden` names that box or not. Everywhere else it is left out. `fields` holds what this person may see of the change and can be `[]`. The client says Saved and "a part that you cannot see was changed". It names no box and no value of that part. `restricted` never excuses a box that this person may see: when the client sent that box and it is not in `fields`, the receipt proves nothing. An edit whose `hidden` names a box and that has no `restricted` proves nothing either. For an edit that the client sent itself, `restricted` counts only when one of the boxes that it sent is in `hidden` or has left the form. Else the receipt is about a change that this person did not ask for, and it proves nothing.
- **An add with a picked key:** the key box is in `fields`, without `asked`, with `shown` and `found`. Both are the same plain whole number: digits only, no zero in front, not 0, no longer than `maxBytes` of the box. It equals `changedRowKey`. `notSeenOnScreen` is never allowed here, and the key is never hidden. A receipt in which it is missing, empty or in words proves nothing.
- **Where the server finds it:** the checker names it in the three row keys of its draft and in none of the lists (`asked`, `screenReadback`, `found` and the bytes), because nobody asked for it. For the view, `shown` is `screenRowKey` and `found` is `fileRowKey`. When the form has no box for the key (`rowKey` without `box`, Camera 3), `changedRowKey` alone names the record. Real drafts of five programs are in `packages/contract/recorded/drafts.json`.
- **An add with a key that the person typed:** `changedRowKey` is that value.
- **An edit** shows the change that was asked for and no other one: each box in `fields` is the key box or one that the client sent, with the text that it sent. `changedRowKey` is `editsRow.key` of the job, always. If the key box is in `fields` too, its `shown` and `found` are that key.
- **A fixed box that this person may see:** in an add its `asked`, `shown` and `found` are the fixed value, all three. `notSeenOnScreen` excuses nothing here.
- **A box without a `fixed` value that was hidden from the sender under the rules when the job was taken.** A fixed box is not meant here: fixed wins, so the point above holds for it. The database wrote `""` for it, and after a change of rights the sender can see it. The client sends every box that it sees, so for its own add this is a box that it did not send. It takes such a box only when `asked`, `shown` and `found` are all there and all empty. `notSeenOnScreen` excuses nothing here. The `hiddenFor` of today says nothing about that time.
- **Any other value in a box that the client did not send**, except the picked key and a fixed box, is no part of its add, and the receipt proves nothing.

#### What an entry has to show

`ReceiptView` refuses a view without these, and `agrees` in `apps/web/src/phone/match.ts` looks at them again together with the form.

| | add | edit | undo |
|---|---|---|---|
| `file` | the file of the form | the file of the form | the file of the form |
| the record | `changedRowKey` | `changedRowKey` | `goneRowKey`, `targetJobId` and `laterJobsSame: true` |
| `rowsBefore` and `rowsAfter` | both, and one row more | both, and the same number | both, and one row less |
| `fields` | at least one box | at least one box, or `restricted: true` | `[]` |
| `hidden` | the boxes that this person may not see | the same, and then `restricted: true` has to be there | `[]` |

The only exception is the view of a phone with its camera in front of the old computer of a shop (`place: "old_pc"`). It sees neither the file nor the key nor the number of rows, so it may leave them and its boxes out. Such a view is never shown as Saved.

## Who may do what

The database refuses everything that is not in this table, whatever the page shows.

| Function or message | Owner | Staff | Guest, in their own guest shop |
|---|---|---|---|
| `add_job` (only `add` and `edit`; other kinds have their own function) | yes | yes, never with a field that is hidden from staff. The fixed boxes come from the form, so they are no reason to refuse | yes |
| `read_job`, `find_records` | yes | yes, without hidden fields | yes |
| `keep_mine`, with the version and the hash of the record that stood on the screen | yes | their own job | yes |
| `take_keyboard`, then `press` and `give_keyboard` | yes | only if no field is hidden from staff | yes |
| `preview_undo`, `request_undo` | yes | their own job | yes |
| `restore_copy`, `pause_line`, `resume_line` | yes | no | yes |
| import, download, learn, invite | yes | no | learn, and the first session invites |
| `POST /cut` | no | no | yes |

- **The preview of an undo takes a moment.** The first `preview_undo` answers `{ "state": "pending" }`, because a machine has to make the preview. It holds no number. `null` means the same and stays allowed, as settled in Q5 of `PLAN.md`: every client reads both. When the preview is there, the answer is the `UndoPreview` itself, without `state`. Each preview belongs to the person who asked for it, and only that person gets this answer. It is the only place where a client reads `previewId`, and the record that goes stands beside it. So a `request_undo` with that `previewId` from the same person shows that the answer arrived. When the answer gets lost, the phone asks again and gets the same preview. While the answer is `pending`, the phone rings `/wake` without a job number, and asks again every 2 seconds with the head that it knows by then. It rings again every 10 seconds. After 2 minutes it stops and says that nothing was changed. A new tap goes on with the same preview, as long as that one counts. `endsAt` is the end for saying yes. An undo that was taken before that keeps its preview, however long it waits in the line.
- A refusal of `preview_undo` or `request_undo` is a 409 whose `details` holds one word of this table. Undo is only offered on an entry that was added.

| Word | When | What the phone does |
|---|---|---|
| `only_an_add`, `not_saved` | the entry is no saved add | it says that this entry cannot be undone |
| `changed_later` | somebody touched the record after the add. Also when the checker says `conflict` about the trial book | the same |
| `cannot_rebuild` | a later job cannot be made again exactly. The runner that holds the preview may say so itself, because then there is no trial book for the checker. Also when the checker says `undo`, or refuses the trial book itself, because then it was not made again exactly | the same |
| `index` | the checker cannot say whether an index of the trial book is right. Its own code is `index` too | the same |
| `preview_too_large` | the record that would go does not fit into a message, so nobody can show it | the same |
| `preview_failed` | our service failed: an input of the checker is missing or wrong, like the codes `day` and `map`. This says nothing about the entry | it says that it did not work this time, and a new tap asks for a new preview |
| `book_moved` | the head is no longer the one that the phone named, or the one of the preview | it asks for a preview again with the new head, inside the same 2 minutes, and shows the new one |
| `no_preview` | the preview was over before the person said yes, or there is none for this person | it asks for a new preview and shows that one |

These words come only before there is a job. When the book moves after `request_undo` was taken, the job itself ends as `conflict`, and the phone offers a new preview.

- **"Their own"** means the author that the database stored with the job: the signed-in person or the guest session. It is never the `deviceId`, which comes from the request.
- The screen and the bytes show every field. So the door gives a page `sees: no_screen` when a field is hidden from its role, and the machine sends that page no `screen` and no `bytes`. The page shows the steps in words.
- `open_guest_shop` has a limit for all visitors together and one for each address, because it works with no credential.
- `publish` refuses when the receipt's `jobId`, `kind`, `parentRev` or `sha` is not the one it was called with, when `asked` is not the job's own `values`, or when the checker's row is for another request, map or parent.
- A job made before a change of place never runs after it: `place_version` is compared at intake, at claim and at publish.
- Every receipt in a job event, a snapshot or an answer must match that job on both `jobId` and `kind`.

## Proof for an undo

An undo job carries `targetJobId`, `expectedHead` and `previewId`, and never changes.

### The preview

`UndoPreview` is `{previewId, targetJobId, expectedHead, gone, laterJobs, endsAt}`. `gone` holds exactly one record: the one that the add made and that goes now.

The server makes it from the checker's answer about the trial book. There `rowChanges` are the raw rows by the columns of the file, and `records` are the shown values by the keys of the form. `DATABASE.md` keeps the two apart, in `checks` and in the preview:

| Field of `gone[0]` | Value |
|---|---|
| `file`, `rowNumber`, `key` | from `rowChanges.deleted[0]` |
| `before` | `values` of `records.deleted[0]`, by the keys of the form, without the boxes that this person may not see. `records` has no `rowNumber`, and `rowChanges` has the names of the columns, so neither is enough alone |
| `after` | always `null`, because the record goes. An empty list, a second record or an `after` with values is no preview |
| `beforeBytes`, `afterBytes` | `null`. The person needs no bytes |

When the two rows do not name the same key, there is no preview.

The client shows a preview only when `file` and `key` are the `file` and the `changedRowKey` of the receipt of the saved add, and when the rest of `before` fits too. When the form has a box for the key, that box is in `before` and says the same key. When it has none (Camera 3), `before` has the same boxes as `fields` of that receipt, no more and no fewer, and each value is the `found` of that box. Any other preview is an answer that does not fit. The person could say yes to somebody else.

The preview has no hash. For the person it is bound to the revision of the book (`expectedHead`) and to the record in `gone`. The database keeps the hash of the trial book for itself, in `previews.sha`.

### Who checks what

One owner for each check, so nobody counts on the other:

| Check | Owner |
|---|---|
| The target is a saved add of this shop, the person may take it back, and the head is still the same | the database, at `preview_undo`, at `request_undo` and again in `publish` |
| The preview is ready, not over, and was made for this person | the database, once, at `request_undo`. The same request again gets its job, also after the end of the preview |
| The books: only the record of that add is gone, nobody touched it since, every other record has the same bytes, also in its memos, and stands in the same order. The place numbers after the gap may move | the checker. It knows nothing of previews and gets none |
| The book is the one that the person said yes to: the hash that the checker found equals `previews.sha` | `publish`, in its own transaction, before the head moves |

### What the server gives the checker for an undo

Nothing of this comes from the machine, except the new book, its draft and its days. The example: the add found the head at 7 and made revision 8. The head is 10 now, and nobody touched the record.

| What | Where it comes from | Example |
|---|---|---|
| `job` | the stored request of the undo. For the trial book of a preview there is no job yet, so the database builds a request for the checker alone, with the `previewId` as its `id`. It never goes into `jobs` | `kind: "undo"`, `expectedHead: 10` |
| `map`, `fields` | the map that the add was typed with, and the boxes of that version of its form | `customer` of SCCV |
| `parentRev`, `parentSha`, and the files of the parent | the head now. It equals `expectedHead` | 10, the files of revision 10 |
| the files of the new book, `draft` | from the machine that made the undo on a side copy | |
| the files of the target | the whole book as the add left it: the stored copy of `targetRev` | the files of revision 8, and not of 7 or 10 |
| `targetRev` | the revision that the add made. It is `undoes.receipt.parentRev` plus 1 | 8 |
| `undoes.receipt` | the full receipt of the add, as the checker accepted it: without `shopId` and without `rev`, which the database added later | `parentRev: 7`, its `sha` is the hash of revision 8 |
| `undoes.rowVersion` | the version that the record got from the add: `copy_records` at revision 8 | 1 |
| `rowVersion` | the version of the record now: `records`. If it is another one, the answer is the refusal `conflict` | 1 |
| `undoes.otherRows`, `undoes.grew` | the answer of the checker to the add, kept in `checks` | file name and SHA-256 of the row, file name and bytes: `{"OTHER.DBF": "9f2c..."}`. `{}` when there was nothing, and `grew` is always `{}` now |
| `machineDays` | the two days of the machine that made the undo, kept with the attempt of the job or of the preview | `{"start":"20270105","end":"20270105"}` |

**`rowVersion` only goes up, also after a delete and a restore, and an undo relies on it:** when the record of an add was deleted and a newer one has the same key and the same bytes, that one has version 2, so the undo of the add with version 1 ends as `conflict`, and with version 1 again the undo would take away the newer record. Point 5 of `DATABASE.md` says how the number is found.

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

## Guest shops and joined phones

| Call | Who | What it does |
|---|---|---|
| `make_invitation {guest_credential}` | the first session | Makes an invitation and gives `{invitationId, link, endsAt}`. The link is shown once and works once. `invitationId` opens nothing |
| `list_joined {guest_credential}` | the first session | Gives the phones that joined and are still in the shop: a list of `{invitationId, joinedAt}` |
| `inspect_invitation {invitation}` | anybody with the link | Gives `{name, kind, endsAt}`: the name of the shop, `guest` or `shop`, and when the invitation ends. It uses nothing up |
| `join_guest_shop {invitation}` | anybody with the link | Uses the invitation up and gives a `GuestShop` with a credential of its own. `GuestShop` has no name in it |
| `end_guest_session {guest_credential, invitation_id?}` | every session | Ends the session that calls. With `invitation_id` (the `invitationId` of the two calls above) it ends the phone that joined with that invitation, or an invitation that nobody has used yet. Only the first session may do that. The shop goes on |
| `end_guest_shop {guest_credential}` | the first session | Closes the shop. All its sessions and invitations end in the same step |

A wrong, used or ended invitation answers 410. No app calls `make_invitation` and `list_joined` yet, so these two names can still change. The other names are the ones in the apps.

## Choosing a shop

Every function takes `shop_id`. Our clients always send it, also for somebody with one shop.

The server accepts a call without it when the person is in one shop only, and means that shop. Somebody who is in two shops or more must send it: without it the answer is a 409 with `which_shop` in `details`, and nothing is done. This is so for `add_job` too: the `shopId` inside the job does not count as the answer to "which shop". A job whose `shopId` is another one than `shop_id`, or than the one shop of the person, is refused.

- This was already so for `take_keyboard`, `restore_copy`, `preview_undo`, `pause_line` and `resume_line`.
- The same rule holds for `read_job`, `keep_mine`, `request_undo`, `add_job` and `find_records`.
- Only `open_guest_shop`, `inspect_invitation` and `join_guest_shop` have none, because there is no shop yet. Every call checks the right in that shop.

Every function that gives back a job gives a `JobAnswer`: the job as in a snapshot, with its `shopId` and the `rightsVersion` of the caller. A client refuses the answer when that is another shop, just as it refuses another `id` or `kind`.

- `read_job` answers `null` when this shop has no such number. Then the client may send the job again.
- A shop that has ended answers 410. The client keeps the job. A shop that does not exist or is not yours gives the same 410. There is no 404.

## Two phones, one draft

`add_job` with a draft that is already accepted makes no second job and uses no second number. It answers with the accepted job, and its `id` can be the one that the other phone made. The answer carries `draftId`.

The client follows that `id` from then on when `draftId` is the draft that it sent, and `shopId` and `kind` fit too, and the number that it made itself is never used again. **It follows the job and no more.** The phone says that its own values are saved only when every value that it sent stands in the receipt and is the same. When the other phone finished the draft with other values, or when a box that this phone sent cannot be compared any more because it is hidden now, the phone says that another person finished it and shows that entry. It never says that its own values are saved, and it does not say "could not tell" either. Without a fitting `draftId` an answer with another `id` says nothing about the entry. `read_job` with the number of the second phone answers `null`, so the second phone sends again and gets the accepted job.

## New since Dec 31

What the server side has to do, in the order to build it: each step works without the ones after it. Each row names the change, and the text above or `DATABASE.md` has the rule.

**T** means that the point touches the tables. Eleven migrations are written already. Edit none of them: each change is a new migration that goes forward. **Apps on `main`:** "no" means that the apps on `main` do not read it yet, and `lane/rules` brings it. "-" means that no app sees it.

### First: what the tables need

Two lists, by what goes wrong when a point comes later.

**Before the next live save.** Nobody can find these out after the save.

| What | Where |
|---|---|
| who made a job | `jobs.made_by`, or `jobs.made_by_session` for a guest |
| the highest version that a key ever had | `copy_records.row_version`. No row goes while the shop lives |
| the revision that last changed a record | `records.rev`, `copy_records.changed_rev` |
| the draft that the checker accepted | `checks.proof` |
| the raw rows and the shown values of a change, apart | `checks.row_changes` and `checks.records` |
| which runner made an attempt | `machines.runner`, `attempts.runner` |
| what an add left in other files, and the days of its machine | `checks.other_rows`, `checks.grew`, `attempts.machine_days` |
| which program, which map and which steps made a job, for a later undo | `jobs.program_version`, `jobs.map_form`, `jobs.map_version`, and the steps with the attempt |
| the session and the device that a job came from | a table for the sessions of members, like `guest_sessions`, and the session in `jobs` |

**Before its own feature.** These can wait until that feature is built, but not longer.

| What | Where | Before |
|---|---|---|
| the number for the rights of a person, and the message to the machine when it changes | `members.rights_version`, `guest_sessions.rights_version`, the counter for both in `shops`, and rows like the ones in `wakes` | the next live picture, because our new apps refuse one without the number |
| the map for the checker of each program version | `programs.checker_form`, `programs.checker_map_version` | the first visit at the desk, restore or import |
| the frozen copy of an accepted return: name, version, hash and evidence | `attempts` | the first visit at the desk |
| who asked for a preview, its claim, its attempt and its days | `previews.asked_by`, `state`, `fence`, `runner`, `attempt`, `machine_days` | the first preview |
| the preview that a taken undo keeps: the exact stored object and what the checker found | `previews.object`, `object_version`, `sha`, `row_changes`, `records`. The undo job names it in its `previewId` | the first undo |

### Step 1: the shop and the caller

| # | | What | What to do | Apps on `main` |
|---|---|---|---|---|
| 1.1 | T | **Who made a job** | Store the person or the guest session with the job. Use only that for "their own", also after a change of device | - |
| 1.2 | T | **`rightsVersion`** | In every picture and every `JobAnswer`. `may_open`, the signed ticket, both readers of the ticket and the reads of the machine change in one step, because the reader in Rust refuses a ticket with a field that it does not know. Point 67 of `DATABASE.md` | they read it and drop an answer with a lower number. What goes at a higher one: see the table below |
| 1.3 | | **`shop_id`** in `read_job`, `keep_mine`, `request_undo`, `add_job` and `find_records` | Optional, as in the five functions that had it. Somebody in two shops who leaves it out gets 409 `which_shop` | yes |
| 1.4 | | **No 404** | 410 for a shop that does not exist, is not yours or has ended. `read_job` answers `null` for a number that the shop does not have | yes |
| 1.5 | | **`hidden` is a list** | The keys of the boxes that you took out for this role, `[]` for none. Before it was true or false | yes |
| 1.6 | | **The calls for guest shops and joined phones** | `make_invitation`, `list_joined`, `inspect_invitation`, `join_guest_shop`, `end_guest_session`, `end_guest_shop` | the phones know `join_guest_shop` and `end_guest_session` without `invitation_id` |
| 1.7 | | **The form for a client** | Add `file`, `rowKey` and, on a box, `fixed` | yes |

### Step 2: one checked save

| # | | What | What to do | Apps on `main` |
|---|---|---|---|---|
| 2.1 | | **The key that the program picks** (SCCV: `code`) | `add_job` comes without it. Put the key box into `fields` of the view, without `asked`, with `shown` from `screenRowKey` and `found` from `fileRowKey`, and the same number into `changedRowKey` | yes |
| 2.2 | | **Fixed boxes** (SCCV: `group`, N) | `add_job` comes without them, and a call that holds one is refused. Write the `fixed` value into the stored request. The receipt carries the box with `asked`, `shown` and `found` | yes |
| 2.3 | | **Empty boxes** | Refuse an add in which another box is missing that the sender may see. Write `""` for a hidden one | yes |
| 2.4 | | **Every answer with a job is a `JobAnswer`** | Give the job with its `shopId` | yes |
| 2.5 | | **Numbers, keys and texts** | The table "Units and starting points". Answers from `jsonb` | yes |
| 2.6 | T | **The accepted draft** | Keep the draft of the checker in `checks`. `publish` uses that one and no other | - |
| 2.7 | T | **`hash` of a record** | `check::seen_hash`, point 4 of `DATABASE.md` | - |
| 2.8 | T | **Starting records** | `rev: 0`. `copy` is the book at `rev`, not at the head | yes |
| 2.9 | T | **`machineDays {start, end}`** | Take the two days from the machine that typed, keep them with the attempt and pass them on as they are. Point 37 of `DATABASE.md` | - |

### Step 3: recovery and live reads

| # | | What | What to do | Apps on `main` |
|---|---|---|---|---|
| 3.1 | T | **One runner for each attempt** | Point 71 of `DATABASE.md` | - |
| 3.2 | | **One version, one content** | Raise `stateVersion` with each change of the job itself: its state, its reason, its receipt | yes |
| 3.3 | | **A picture is one moment** | `headRev`, jobs, `paused` and `eventNo` from one state of the database | - |
| 3.4 | | **Room in a message** | 60 waiting jobs, 50 records, and a named refusal above that. Room for a job that goes back to waiting. `receiptTooLarge` for a job that does not fit, `op: "too_large"` and `answer_too_large` for a record | they read the two new fields. The web has the words for the refusals (`lane/web2`), the phones do not yet |
| 3.5 | | **The end of a shop** | Waiting jobs are `dropped`, a job that has begun is `unsure`. Point 18 of `DATABASE.md` | - |
| 3.6 | T | **Jobs that the database builds** | The device and the session of the caller, point 73 of `DATABASE.md`. The map for the checker, point 74 | - |
| 3.7 | T | **A visit at the desk** | A return in time is kept with its frozen copy and may still be published. Without one it is `unsure` and never typed again. `DATABASE.md`, "Checks by kind" | - |
| 3.8 | | **Two phones, one draft** | `add_job` with a draft that is already accepted answers with the accepted job and with `draftId` | yes |

### Step 4: edit and restore

| # | | What | What to do | Apps on `main` |
|---|---|---|---|---|
| 4.1 | | **An edit is never complete** | At least one box that the sender may change, and nothing filled in | yes |
| 4.2 | | **`restricted`** | In the view of an edit that changed a box which this person may not see | yes |
| 4.3 | | **Keep mine** | Point 72 of `DATABASE.md`. The client sends the version and the hash that the person saw, and never reads a newer record after the tap | `lane/web2` has it for the web and `lane/fixapps` for both phones |
| 4.4 | T | **The version after a delete or a restore** | One more than the highest that the key ever had | - |
| 4.5 | | **The view of a restore** | Add `sameAsRev` | yes |

### Step 5: undo

| # | | What | What to do | Apps on `main` |
|---|---|---|---|---|
| 5.1 | T | **The preview is checked** | A claim and an attempt of its own. The machine makes the trial book, and the checker judges it like an undo and alone writes the result. It belongs to the person who asked. Point 64 of `DATABASE.md` | - |
| 5.2 | | **The answer of `preview_undo`** | `{ "state": "pending" }` or `null` while it is made, without a number. Then `gone` with exactly one record | yes for the answer. The web asks again by itself (`lane/web2`), the phones do not yet |
| 5.3 | | **The words of a refusal** | The table under "Who may do what" | the web has the words for a search and for an undo (`lane/web2`), the phones know none |
| 5.4 | | **Later adds keep their keys** | 24 stays 24 when 23 goes, or the refusal is `cannot_rebuild` | - |
| 5.5 | T | **The input for an undo** | Everything in the table under "Proof for an undo" | - |
| 5.6 | | **The hash of the preview** | `publish` compares the hash that the checker found with `previews.sha` | - |
| 5.7 | | **The view of an undo** | `file`, `targetJobId`, `goneRowKey`, `rowsBefore`, `rowsAfter` and `laterJobsSame: true`, all required | yes |
| 5.8 | | **Undo rights** | Staff may take back their own adds, a guest the ones of the own guest shop, the owner all | the server decides it alone |

### What the apps still have to learn

The server does nothing for these. They say what the code makes of a right answer today. What has the name of a lane beside it is not on `main` before that lane has landed.

| Rule | Web | iPhone | Android |
|---|---|---|---|
| One bad entry in a picture spoils only itself | yes | yes | yes |
| Two contents under one `stateVersion` prove nothing | yes, also across a rise of the rights: `lane/web2` | the same: `lane/fixapps` | the same: `lane/fixapps` |
| An answer older than a word about its entry proves nothing, a readable state counts without its receipt, and a `null` ends the history of its number | yes: `lane/web2` | not checked | not checked |
| A starting record has `rev: 0` | yes | yes | yes |
| A refusal has its word in `details` | in part, it keeps the word and does not say it yet | no, the same | no, the same |
| The fill and the pattern of a box | yes | yes | yes |
| A higher `rightsVersion`: old views go, open numbers stay | yes: `lane/web2` | in part. Old answers, found records, the receipts and every copy of a record in memory and on the disk: `lane/fixapps`. An open question about an undo stays on the screen | as on the iPhone |
| A missing box is measured against the role of the person who gets the receipt, and an empty box that the database wrote is taken | yes | yes | yes |
| A draft that another phone finished with other values is followed, and is not called Saved for these values | yes | yes | yes |
| `restricted`, `search_too_wide`, `answer_too_large` and the refusals of an undo have words | yes: `lane/web2` | no | no |

### What the checker will say or ask for soon

The checker gives these now. The server and the clients still have to follow. `ReceiptView` has the two fields for `notInIndex` already.

| Field | What it is | What to do |
|---|---|---|
| the refusal code `index` | `{code: "index", about: <file name>, why}`, and `why` begins with "cannot say". The checker cannot say whether this index is right: nobody can read its rule, or nobody has seen what the program makes of a letter in its key. It can come for every kind but a restore, and for the list of records | The same as with every refusal: publish nothing, the head stays. Do not show it as damage, because it proves none. Do not try again, the same book gives the same answer |
| `repaired` | a list of file names, like `["CVICLI1.NTX"]`, at the top of the answer beside `otherRows`. Only from a visit at the desk, left out when empty. This index was broken before the visit and is proven now | Keep it in `checks` and show it to the person |
| `changedNotRead` | a list of file names, like `["IMPRESS.DBF"]`, in the same place. Only from a visit at the desk or an import, left out when empty. This file changed, and nobody has read all of it | Keep it in `checks` and show it to the person |
| `deletedPlaces` | a list of `{file, rowNumber}`, like `[{"file": "CVBCLIEN.DBF", "rowNumber": 24}]`, in the same place. Only from a visit at the desk or an import, left out when empty. This place of the table holds a row that is marked as deleted, and the visit or the import brought it or changed it. No list of records shows it | Keep it in `checks` and show it to the person |
| `changedRowKeys` of a desk visit and of an import | not only keys of records. For a table that the map does not describe it holds the number of the place of the row, a bare number like `"12"` without the name of the file. `rowChanges` in the answer says which file it is | Never look such a key up as a record. Use `rowChanges` |
| the size of a row in `rowChanges` | at most 64 columns in a table and 2,000 characters in a value, for every table of the book | A job that changes a row with more is refused. The server can keep these sizes as its limit |
| `files`, `bookFiles` | the input gets an optional field `files`: the list of the files of the program with one role each (table, memo, index, counter, words, kept), in the form of `programs/<id>/files.json`. For the records of a book the same list goes beside `map` as `bookFiles` | Nothing for our five programs: the checker has their lists inside and refuses one that is handed in. For a learned program the list must be there, or the answer is the refusal `map` about `files` |
| the refusal code `undo` | also for an undo that a later job made impossible to do exactly. `why` sends the person to the program at the shop | The same as with every refusal |
| `notInIndex` | a list of `{file, key, index, sameAs, boxes}`, like `[{"file": "SOCIOS.DBF", "key": "24", "index": "SOCIOS01.CDX", "sameAs": "23", "boxes": ["name"]}]`, at the top of the answer beside `repaired`. Left out when empty. The record `key` is saved, but this index holds each name only once and has it for the record `sameAs` already. So the old program shows `sameAs` when somebody looks for the name. `sameAs` is missing when nobody holds that name any more: then the program finds nobody under it. The first import of a book can have such records too: that is a yes. `boxes` is always there: the list of all boxes of the form that the index is made of, with at least one, or `null` when the checker does not know them all. It is never `[]`. It can come with every kind but a restore. It is a yes and no refusal | Keep the whole list in `checks` and put it into the view of the receipt as the text below says |

**`notInIndex` in the view of a receipt** (the checker gives it, and `ReceiptView` has it):

- An entry there is `{file, key, index, sameAs}`, four texts. Take `boxes` off: a phone refuses it. An entry of the checker without `sameAs` does not go into a view until the phones know it: today a phone could not read the whole receipt. Keep it in `checks`.
- It is a note and no proof. It never makes an entry Saved and never takes Saved away. Left out when there is nothing to say, never an empty list. When an entry of it cannot be read, the whole receipt counts as one that nobody can read.
- **Nothing hidden gets out, as with `hidden`.** `key` and `sameAs` are keys of records, and in a learned program a key can be a name. So the server decides for each entry and each person:

| | What the server finds, in this order | Who gets the entry |
|---|---|---|
| 1 | this person may not see the record `key` or the record `sameAs`, or one of these two keys | not this person |
| 2 | `boxes` is `null`, missing, `[]` or anything else than a list of texts: not known | only a person with the role `owner`, not a guest |
| 3 | this person may not see one of `boxes`, or the form of this person does not have it | not this person |
| 4 | none of these | this person |

  Where a person does not get it, leave the whole entry out and say nothing about it. Look first if `boxes` is a list: a check like "is one of them hidden" says no for `null`, and then the note would go out.
- A view holds at most 20 entries. Take out first what this person does not get. Then sort the rest by file, then key, then index, each by the code points of its letters, and send the first 20. The order decides only which 20 go out: a client takes the same notes in another order for the same. `notInIndexMore` is the number of the others that this person would get, left out when there are none. Never cut before you take out: then a missing entry would give a hidden key away.
- The words for the person: "Saved. The old program lists this name only once, so look for it by its number."

## Open points

Three edges that the last reading left. None of them is urgent, and each has its rule.

- **The key itself is too large for a `too_large` record message.** When even the key does not fit, send a numbered invalidation for the whole form without the key, and withdraw its displayed records. Its form: a `record` message with `op: "too_large"`, `rev` and `formId`, and without both `key` and `rowVersion`. One of the two alone is refused. All readers of the contract know this form. What a client then does with the records on its screen is not built yet.
- **A shared draft whose receipt does not fit.** When `receiptTooLarge` is true, follow the accepted job number and say could not tell until a readable receipt arrives, including for a shared draft.
- **Notes that make a message too large.** A valid note changes no proof in a readable receipt. When the notes make the message too large, the rule for `receiptTooLarge` applies.

Questions to the builder of the server. None of them is a rule yet, and the clients do not count on an answer:

- **May a `reason` look different by rights?** `DATABASE.md` names no filter for it. Until somebody answers, the clients compare two reasons only under the same `rightsVersion`.
- **The invalidation of a whole form** has the form above, the smallest one that the promise needs. Does the machine know that a key does not fit before it sends?
- **A box that the screen cannot show.** The machine has to leave it out of `screenReadback`, and the view has to leave `shown` out for it: no `null`, and no value beside `notSeenOnScreen`. Is that possible on both sides?
- **The `reason` of a job that goes back into the line.** `report_failure` keeps one, so a picture and `read_job` show it. Does the `job` message of that version carry the same one?
- **The box of the key.** A form that hides it is refused. Does the intake of a learned form look at that too?
- **A fixed value in a hidden box.** The form for a client has to leave `fixed` out at a box that is hidden from the role of the person who gets it. The form on the server keeps it, so no schema can refuse it. Where is the form for a client made, and does that place know the role?
- **A box that left the form while an edit of it is open.** The clients need `restricted: true` in the view of that edit. Does the rule for `restricted` in the database see a box that is gone, and not only one that is hidden?
- **The boxes at the intake.** `add_job` may run the cases of `recorded/intake.json`. Should it?
