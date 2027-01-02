# The Android app

The app works from the first tap to the receipt against a small test shop.
It has not met the real backend yet, because that is not live.
A build without addresses says "not connected yet" and keeps each entry on the phone.

## Build it

Use JDK 21, from `apps/android`. The wrapper checks its own download.

```
./gradlew :core:test :app:testDebugUnitTest :app:lintRelease :app:assembleRelease
```

Three settings connect it. Without them it stays "not connected yet". The
fourth is our web page: only its links can invite a phone into a shop.

```
./gradlew :app:assembleRelease -PBACKEND_URL=https://... -PBACKEND_KEY=... -PGATE_URL=https://... -PSITE_URL=https://...
```

The words come from the web's list. After a change of words, run
`python3 words/strings.py`, or with `--check` to compare only.

Every package in the app needs its line in `licences/packages.txt`, and the
build makes the screen "Licences" from it. A package without one stops the
build. Read the licence of the new package, and of what it carries inside.

What was read inside the scanner, zxing-cpp 3.2.3: its CMake puts libzueci
(BSD-3-Clause) into every reader, and that holds a UTF-8 decoder (MIT). The
tables of both are in the library that the app ships. libzint is in the source
and not in the app, because the app reads codes and makes none. The rest is
under Apache 2.0. In the files of libzueci stands only the name of its licence,
so the words of it come from libzint 2.15.0, from which it was made.
`LicenceTest` fails without them, and for another version of the scanner.

| Piece | Version |
|---|---|
| Oldest, target and compile Android | 10 (29), 16 (36), 17 (37.0) |
| Gradle, Android plugin, Kotlin | 9.9.1, 9.5.3, 2.5.0 |
| Compose list | 2026.09.00. The next one needs SDK 37.1. |

## What the contract does not have yet

The app needs these from the backend. Until then they are proposals, and only
the test shop answers them.

1. **Join.** `join_guest_shop {invitation}` answers like `open_guest_shop`
   (point 43 of docs/plan/DATABASE.md).
2. **The code of an invitation.** `https://<our site>/join#<20 to 200 letters>`
   (point 48). The app takes it only over https, from the host in `SITE_URL`
   and with a whole token. A code that a person types is only the token. The
   app opens no web link by itself.
3. **The name of a shop before the tap** (point 42). No function for it is
   named yet. So the screen says "The code does not say which shop it is", and
   a joined shop is shown by the first four letters of its number.
4. **Our label on a record.** `1994:record:<form>:<key>`.
5. **Delete my account.** The app calls `end_guest_session` and then empties
   the phone. A signed-in account needs a function of its own.
6. **Pushes.** The lock screen reads the `job` and `box` messages of the live
   line as text. There is no function yet that takes the address of a phone.

When a late join or open answers after the person went on, the app gives the
key back with `end_guest_session`. Please accept that at any time.

## The form

- The app carries the bytes of `programs/sccv/form.json`. A test fails when the
  two files differ.
- Name, postcode and state stand first, because the program needs them. The
  others wait under "More".
- The phone never sends the customer number. The machine finds the next free
  one. The buying group always goes as N, and nobody is asked for it.
- An entry with an empty box that the program needs does not reach the line:
  the form asks for it, and the line itself refuses it too.
- A postcode that starts with 0 loses that 0 in this program. The form shows
  what 1994 writes before Save, and does not stop the person.

## How it keeps an entry

- Each entry is on disk before it goes out, with its number and its shop.
- The same number goes out with the same words, or not at all.
- Before an entry goes out, the disk says so. After any answer but a clear one
  the shop is asked about its number before anything is sent again.
- OkHttp sends a request again by itself when the line breaks. The app forbids
  that (`Once` in Net.kt), or an entry would go out twice without a question.
- An entry of one shop never goes to another shop.
- The shop of an entry is written down before the first send. A "No" to sending older entries to a joined shop is stored in the same step as the new shop. They stay on the phone until the person sends them or throws them away.
- An answer that nobody can read is "Could not tell". The app asks again with the same number, and a line with such an entry waits for it.
- On Android 13 and later the picture among the last apps is empty (`setRecentsScreenshotEnabled(false)`). On Android 10 to 12 it still shows the form. The only other way there is `FLAG_SECURE`, and that also blocks normal screenshots, so it is not used.
- An answer longer than 1 MB is thrown away unread. It tells nothing about an entry.
- A scan for a box can never join a shop. An invitation waits for a tap, and
  nothing is asked over the network before that tap.
- The key of the shop is sealed with a key in the safe of the phone.
- "Delete my account" asks the server to end the session as long as this phone
  has the key, also when the phone thinks that the shop is over. The server's own
  "over" counts as done. Without an answer nothing is deleted, and the app says so.
- "Delete my account" empties the line, refused and unread entries, receipts,
  drafts, the number of the phone, the sealed key, waiting work and the lock
  screen. The next entry carries a new phone number of its own.

## The seven promises

Both apps keep the same seven, and both hold them in the same way.

| | Promise | Where |
|---|---|---|
| A | One function says what is known about an entry. Form, list, history and lock screen all ask it. Only an answer to `read_job` proves Saved or Undone. Everything else is a hint. See "One book" below. | `Now.said`, `Book.kt` |
| B | Saved needs the receipt of this very entry: its number, its kind and its place. Every sent box stands there once with these exact words, and in a new record no other box is filled. In the file every letter counts. Only for what stood on the screen does a box with a pattern or a number rule allow for signs and leading zeros. One function decides it for the form, the list, the lock screen, the history and the disk. | `Proof.kt`, `Receipt.kt` |
| C | What went out once is asked about before it goes again, under the same number. A new number for the same words needs a "not known" from the shop, or a yes to the question that there may be two. A try takes its place before that question, so two taps are one. A refusal after an earlier try counts only when the shop does not know the number. | `Outbox.kt`, `Line.isThere` |
| D | Nothing is taken that cannot be kept. The form keeps the words and says that the phone is full. | `Session.keep`, `PhoneModel.hold` |
| E | Draft, open record, search result, history and refused entry carry their shop. The change of shop and all that happens to them is one write. | `Session.enter` |
| F | Three numbers: never left the phone, went out and unknown, refused. All three hold the shop, and a count that fails stops the deletion. "Was it ever sent" and "may it be sent now" are two questions. Only what never went out waits on this phone. | `Session.stake` |
| G | A digit of any script becomes the right digit or is refused. | `latinDigits` |

Words that go out again are asked about too, the same way as in
`apps/web/src/app/twice.ts`. Each entry knows the first entry with its words and
every number they got since. The new number is written beside all of them in the
write that keeps the new entry, so before it goes out. When one of these numbers
can be in a book, Save sends nothing and asks. Only "Save it again" is a yes, a
second tap on Save is not. This holds after a restart and in the next shop. A
number that fell out of the list counts as one that can be in.

`PromiseTest` holds one case for each. `RandomTest` walks random days on the
real file: save, change, undo, lost and late answers, old snapshots, a new
connection, death after any write, a full phone, joins, ends, wrong receipts of
six kinds, a first picture that comes late or leaves an entry out, a record that
somebody else takes back, an end while an entry waits to go again, two taps on
Try again, and drafts. A small shop in the test is the truth, and the promises are checked
after every step. 400 days run with every test run. More of them, or one of them
with every step:

```
RUNS=12000 FIRST=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest' --rerun
RUNS=1 FIRST=61 TALK=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest' --rerun
```

2026-12-31: 12,000 fresh days on the last code, 414,334 steps, none failed.
A seed walks the same day only as long as the test does not change. These failed
first, and the app was changed:

| Seeds | What went wrong | Now |
|---|---|---|
| 61, 85, 87, 133 | Words written after the end of a joined shop went into it after a restart | They stay here until the person sends them |
| 958, 1950 | A state heard by a full phone was not written down later, or an older one was | The newest known state is written with the next word about it |
| 10669 | Death between two tries to undo lost the first wish | One write |
| 1002228, 1009183 | A state heard by a full phone was not written down when the next picture left the entry out | It is written with the next picture, whatever that one lists |
| 3001014 | A full phone could not clear the form, and its old words went into the next shop | Only words that nobody has saved yet come along |
| found by reading | The network came back while everything was being deleted, and words still went out | Nothing goes out until the deletion is over |
| found by reading | A line that stopped just before a send still sent | It looks once more, and the entry stands as never sent |
| 11649 | Words that only the form of a full phone held did not stop a new shop | They hold the shop like a stored draft |

Seeds 36, 2540, 4512, 5324, 31399, 36597, 1030 and 11183 were mistakes of the
test's own shop.

A second look at the web's late faults found four more, each with a test of its
own in `PromiseTest`: a slow failure of the door opened a shop that was over, two
taps on undo made two jobs, "Keep mine" could be written twice, and an answer
from book version 0 was still believed in a later book.

### One book

Everything that is heard about an entry goes through one class, `Book`, and everything about the right to see goes through `Right`. Both apps follow rules 1 to 19 of `docs/plan/CONTRACT.md`, with the times of `packages/contract/clocks.json`. In one line each:

- Only an answer to `read_job` proves Saved. What disturbs the entry after the question went out makes that answer late, and then the phone asks again.
- The first late answer about an entry is asked again at once. From the second in a row on the next question waits: half a second, then twice as long each time, at most 30 seconds. An answer in its time, or a tap on "Try again", begins from the start.
- A wait stands still while the app is away, and it is never longer than it is: half a second after the first question that broke, 30 seconds at most. That holds for a question that broke before, while the app was away, and a moment after it came back.
- An entry that the shop had and then forgot goes once more when the person taps "Try again", with the same number. The app always asks first whether it may be typed twice: the machine can have typed it before the shop forgot it, whatever this phone heard last. The same holds when an answer comes to something from before the "no such number": it says nothing about the state, but the shop once had the entry. So the app stops sending it by itself and asks, until the shop has taken it again. Such an answer is also a reason for one question to the shop, because the shop can have taken a slow first send after it said so. This holds for every old answer, also when the person said yes before. Only a tap on the question lets the entry go: to open the row, to look again, a new line, a start of the app and a send in the background do not. "Keep mine" is itself the yes, because the person sees both versions: it goes again under the same number only with a tap, with the version and the hash that stand on the screen. A forgotten undo goes once more too, after the person saw what would go now.
- "No such number" draws a line. What was asked or sent before that answer says nothing about the entry any more, also not "saved". Only its rights count.
- When the line breaks, its last old screen goes away. The next line brings the whole screen again.
- A line owes a picture when it opens and when the phone asks for one. After 8 seconds without it the line is given up, and a picture that comes later does not count, also when the phone slept with its timers.
- A no of the door counts also when it comes late. Only the word about the line of now does not change with it.
- The list keeps the last 12 entries. An older one goes only when it is surely saved or surely undone. Every other one stays until the person has done something with it, or until the shop says how it ended.
- An entry of a shop that is over, or that the phone left, stays in the list when the shop had taken it and its end is not sure. Only three things take it away: the person deletes it, the person puts its words in the new shop, or the person said "It is there". It never goes to the new shop by itself, the new shop is not asked about it, and there is no "Try again". What the shop never took is counted in the question before the phone leaves. "Delete everything" counts both.
- Without a line, plain Saved becomes "Saved at 10:32", with the time of the question that proved it. It stays over a restart.
- The shop's values stand on the screen only while the right to see them was confirmed in the last 30 seconds. They are records, previews, receipts, the old screen, and what the shop put into a box that nobody touched.
- A no from the shop hides them at once. Only a question or a line that began after the no confirms the right again, and never one of the session before.
- A search, and the reading of a record, never repeat because of their own no. The person asks again with a tap. A search that is too wide says so and hides nothing.
- A 401 or a 410 ends the shop, also at the preview of an undo. The call that wakes the machine hears it too. Only the calls around an invitation are left out. A late one from the session before ends nothing.
- When the network goes, or the line was silent for 25 seconds, plain Saved goes at once. Only the answer to a question from after that brings it back. This holds when the phone slept with its timers: the old line is given up before anything is drawn.
- A record that is being changed is read again by itself when the right is back. No answer: again with the growing wait. A no: only with Save.
- After a no the app does not say that the connection is lost. Where an entry, an open record or found records stood, it says that the details can no longer be shown. An empty form says nothing.
- A record that is being changed loses its values with them. Its key, its version and the boxes that the person touched stay, and Save reads the record again first.
- When it was read again, "Save it again?" from before is gone, because that question was about the record of before. Save asks anew. What goes out still names the version that the person opened, so the shop says conflict when somebody else changed the record, and both stand there before anything goes over it.
- What keeps Save from taking the words always stands above Save, and first: the shop is over, the words are of another shop, the record has to be read again, the question, or nothing is changed. An error of something else stands under it and never hides it. The error of a reading goes when the next one works.
- What was typed waits after a 401 for the same person. It goes when another person signs in. A guest is the session itself, so a guest who opens a new shop is another person, and the app asks before anything goes.
- **No value of the shop is ever written to the disk.** The phone keeps the version, the state and the time of the proof. So a restart reads the receipt again, and a full disk leaves nothing behind.
- The file of the app has a new name, `line-3.db`. Files of the older apps are deleted whole at the start. The app is in no store, so only test phones had one.

Limits, accepted:

- Only pictures carry an `eventNo`. So a new line whose first picture is as old as the last picture that the phone saw still confirms the right, also when a message about an entry came in between.
- A line that opened and ended before its first picture makes an answer on its way late too. The entry then shows an older time of "Saved at" until the next answer, and that time is true.
- A doubt ("could not tell") that a full phone could not write down is lost when the app is closed. "Saved at" stays true by its time.
- Android keeps the state of a screen outside of the app. No box of the form is in it, because nobody could take the shop's words back from there. The app keeps what the person wrote itself.
- The notice waits for the answer of the shop too, before it says Saved, and it says the time of the proof with it. Nobody writes the notice again when Android stops the app. There is no push from the server yet.

`RightsTest` walks rights that go up, a picture with lower ones, a no, a no while the door is being asked, another person in the same shop, restarts, late and damaged answers, failed writes, undo and two shops, in any order. On January 1, 2027, 3,000 of these walks broke nothing. CI takes 300. `ConfirmTest` holds what may confirm the right, `PersonTest` holds the record that is being changed, the half typed words and the undos over a restart, and `BookTest` holds the class alone. `ChangedTest` asks the reader about 5,000 messages that a small change made odd, and it answers like the website.

Two more walks come from an independent reviewer, with a shop and a judge of their own: `ReviewWalkTest`, and `ReviewForgetWalkTest` with a shop that forgets entries, a person who sends them again and work in the background. On January 1, 2027, 6,000 seeds from 100000 and 6,000 from 300000 of the second one broke nothing.

### What may move the boxes

A tap lands where the finger saw the box, so nothing that comes by itself may move one. The place of the small old screen beside the name of the form stands there dark before the first picture. Without it the sign for the camera slid to the side, and a tap for it could open the old screen. The line over Save keeps its place when it goes, and a box behind "More" stays when what was wrong in it is right again. `PlaceTest` holds the picture back and compares the places, also on a narrow phone and from right to left.

### No button moves by itself

Tests on GitHub pressed "Add another" where "Receipt" had stood: the full answer came, the panel grew by "Undo" and a line, and everything above it went up. So the buttons of an answer stand at the foot in places that are kept from the first moment: the big ones, then one quiet row with "Receipt" at its start and "Undo" or "Delete" at its end. The words are in the part above, which can be moved by hand when they are long. A finger that went down before the buttons changed presses nothing. `PlacesTest` holds the places before and after every change between all pairs of states, in large letters, long words and from right to left.

### A question is read first

A question after which something is typed again, put back or deleted takes no answer before it was read for one second. Only pictures that were really drawn count, and a gap between two counts for at most 50 ms, so the second does not go by while the app stands still. The button is switched off until then: a tap that comes early, or a finger that went down early and stays, does nothing. Before this, such a tap answered at once. `ReadFirstTest` holds the clock and `ReadFirstFormTest` the early touches. That the time of the pictures on a real phone jumps over a pause as the test does was not looked at.

### What a no of the shop does

408, 429 and 5xx are no answer, and so is a 404, a lost network and an answer that nobody can read. They change nothing that is known. What the app asked by itself goes out again with the growing wait. After a tap on a search the person reads that it did not work.

| Call | 401, 410 | 403 | 422 |
|---|---|---|---|
| `door` | Ends the shop | Hides the shop's values. The next try at the door waits longer each time | Like 403 |
| `read_job` | Ends the shop | Hides the values and gives the line up. Asked again with the growing wait | Like 403 |
| `find_records`: a search or a scan | Ends the shop | Hides the values and gives the line up. Asked again only with a tap | Too wide or too large: says so and hides nothing. Any other: like 403 |
| `find_records`: the record being changed, by itself | Ends the shop | Like a search, and after that only Save reads it | Like a search |
| `find_records`: the other change beside "Keep mine" | Ends the shop | Like a search | Like a search |
| `preview_undo` | Ends the shop | Only this undo ends, and says why | Like 403 |
| `request_undo`, `keep_mine` | Ends the shop | Only this wish is refused | Like 403 |
| `add_job` | Ends the shop, and the entry waits for the person | This entry is refused with its code. When an earlier try may have arrived, the phone says that it does not know | Like 403 |
| `wake` | Ends the shop | Nothing | Nothing |
| `open_guest_shop`, `join_guest_shop` | No shop is ended. The person reads that it did not work | The same | The same |
| `end_guest_shop`, `end_guest_session` | Counts as done | The person reads that it did not work, and nothing is deleted | Like 403 |

A late answer to a question of the session before does none of this.

### One story, one answer

`packages/contract/stories` holds receipts, previews, odd messages, random days and stories that every client answers in the same way, and `apps/stories.json` two more of the phones. `StoryTest` plays all 171 with the real file, line and form, on a clock that the test moves. `ReceiptTableTest` asks about each receipt. Both count the cases, and a word or a step that they do not know is an error.

One story is not for the phones: they ask before they join another shop and delete the entries of the shop before, so nobody can look at such an entry later. The test proves the question and the deletion, and prints the reason.

On the first app of December 31, these old faults were put back one at a time, and the random days failed for six
of them: an answer from before the first picture stays, the receipt of another
job, a box twice, a box too many, "goes again" counts as never sent, "waiting"
counts what went out. The seventh, no place taken for a try, never made two
entries in this app, only two questions. `SameTest` holds that one.

### Five more faults of the web

| The fault | In this app |
|---|---|
| An undo or a record heard in a gap left older pictures good, so Saved came back | It was here. The same for a saved entry that came with an older book |
| "Undone" was forgotten when the book moved | It was not here: the highest version stays beside the entry |
| An old "checking" stayed after a newer picture without the entry | It was here |
| A question without an answer was never asked again | It was here |
| "Keep mine" that went out before was dropped after a clear no | It was here. An undo is still dropped, because it has no words |

Each has a test in `SameTest` that failed on the code before. After a person
clears the form, the phones still ask about the entry before. That is the safer
side.

## What was tried

| Case | Where | Result |
|---|---|---|
| No network, app closed or killed, network back | Emulator, Android 17 | Sent once, 2 s |
| Killed after the shop got it, before the answer | Emulator | One record, asked again after 50 s |
| Phone restarted right after Save | Emulator | Sent once, 36 s after the start |
| Shop does not answer, app killed | Pixel 10, Android 17 | Sent once, 65 s |
| Shop does not answer, swiped away | Pixel 10 | Sent once, 12 s |
| Cold start, debug build, five times | Pixel 10 | 509 to 543 ms |
| Two whole entries by hand, Dec 31, against the test shop on the computer | Pixel 10 | Typed, Saved, receipt shown, each once in the shop |
| The shop's answer is lost, app killed, opened again | Pixel 10, test shop | One entry in the shop, shown as Saved |
| Shop unreachable, app killed, shop back, app opened | Pixel 10, test shop | Sent once, Saved |
| Refused, and an undo | Pixel 10, test shop | The old program's own words; "This entry was undone" |
| Lock screen card | Emulator, Pixel 10 | Android promotes it to a Live Update |
| Register as a Bluetooth keyboard and leave again (taken out later) | Pixel 10 | Works, nothing was paired |

Two of these failed at first. After a quick restart WorkManager did not wake,
so the app has a receiver of its own. And a Pixel kept a lone retry back for
over 31 minutes, so the app sets an alarm: after 2, 4, 8 minutes, then hourly.

On that phone, Android's question about notes stood over the old screen while it
typed. It now comes when the first saved entry is left.

Android 10 and 16 were only tried in Robolectric, on the computer. Nobody has
listened to TalkBack yet. Every button has a name and is at least 48 dp high.
The scanner read drawn codes, but no camera has looked at paper yet.
In the slowest case above the phone was awake and charging. Deep sleep was
not tried.

## Bluetooth keyboard

> Taken out on January 1, 2027: typing into a real old computer is not part of the product. No build of the app asks for Bluetooth. The rest is a record.

It is switched off. No screen starts it, and the shipped app does not ask for
the Bluetooth permission. Only the debug build does, for one test.
It goes on when the camera reads the old screen back and both were tried on
real equipment.

The test that needs a person, on a phone and a spare computer:

1. Install the debug build and turn Bluetooth on.
2. Pair the computer with the phone in the settings of the phone.
3. A small debug screen with one button "type HELLO" is still to be written.
   It must call `start`, `connect` and then the letters of `KeyboardReports`.
4. Open a text editor on the computer and press the button. It must show HELLO.
5. Walk away until the line breaks. The app must say "The connection broke.
   Look at the old screen first." and type nothing when it comes back.

Never try this first on a computer with real records.

## The owner's steps

1. Done: the upload key. The build here stays unsigned on purpose, and the owner signs outside of this repo.
2. Finish the identity check of the Google developer account.
3. Done: the app record `app.typing1994.phone` in the Play Console.
4. Done: the Firebase project for pushes. Put its `google-services.json` beside
   `app/build.gradle.kts`. Git ignores it. The app does not use it yet.
5. Hold the phone over a car door label, a shelf code and an invitation.
6. Ask speakers to read the words. All 19 translations are unreviewed, and the
   app says "draft" for them.
