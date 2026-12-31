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
| A | One function says what is known about an entry. Form, list, history and lock screen all ask it. The highest version stays beside the entry, over a new connection and a restart. While a new snapshot is needed, nothing says Saved. | `Now.known`, `Now.said` |
| B | Saved needs a receipt of these exact words. Every letter and sign counts. Only a box whose form names a pattern or a number rule allows for signs and leading zeros. A sent box that is missing on the receipt is no agreement, and `hidden` excuses no contradiction. | `Receipt.kt` |
| C | What went out once is asked about before it goes again, under the same number. A new number for the same words needs a "not known" from the shop, or a yes to the question that there may be two. A refusal after an earlier try counts only when the shop does not know the number. | `Outbox.kt`, `Line.isThere` |
| D | Nothing is taken that cannot be kept. The form keeps the words and says that the phone is full. | `Session.keep`, `PhoneModel.hold` |
| E | Draft, open record, search result, history and refused entry carry their shop. The change of shop and all that happens to them is one write. | `Session.enter` |
| F | Three numbers: never left the phone, went out and unknown, refused. All three hold the shop, and a count that fails stops the deletion. | `Session.stake` |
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
connection, death after any write, a full phone, joins, ends, wrong receipts and
drafts. A small shop in the test is the truth, and the promises are checked
after every step. 400 days run with every test run. More of them, or one of them
with every step:

```
RUNS=12000 FIRST=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest' --rerun
RUNS=1 FIRST=61 TALK=1 ./gradlew :app:testDebugUnitTest --tests '*RandomTest' --rerun
```

2026-12-31: 10,000 days on the last code, 344,793 steps, none failed. 20,000 days
and 689,398 steps on the code just before it, none failed.
A seed walks the same day only as long as the test does not change. These failed
first, and the app was changed:

| Seeds | What went wrong | Now |
|---|---|---|
| 61, 85, 87, 133 | Words written after the end of a joined shop went into it after a restart | They stay here until the person sends them |
| 958, 1950 | A state heard by a full phone was not written down later, or an older one was | The newest known state is written with the next word about it |
| 10669 | Death between two tries to undo lost the first wish | One write |
| 11649 | Words that only the form of a full phone held did not stop a new shop | They hold the shop like a stored draft |

Seeds 36, 2540, 4512, 5324, 31399, 36597, 1030 and 11183 were mistakes of the
test's own shop.

A second look at the web's late faults found four more, each with a test of its
own in `PromiseTest`: a slow failure of the door opened a shop that was over, two
taps on undo made two jobs, "Keep mine" could be written twice, and an answer
from book version 0 was still believed in a later book.

## What was tried

| Case | Where | Result |
|---|---|---|
| No network, app closed or killed, network back | Emulator, Android 17 | Sent once, 2 s |
| Killed after the shop got it, before the answer | Emulator | One record, asked again after 50 s |
| Phone restarted right after Save | Emulator | Sent once, 36 s after the start |
| Shop does not answer, app killed | Pixel 10, Android 17 | Sent once, 65 s |
| Shop does not answer, swiped away | Pixel 10 | Sent once, 12 s |
| Cold start, debug build, five times | Pixel 10 | 509 to 543 ms |
| Lock screen card | Emulator, Pixel 10 | Android promotes it to a Live Update |
| Register as a Bluetooth keyboard and leave again | Pixel 10 | Works, nothing was paired |

Two of these failed at first. After a quick restart WorkManager did not wake,
so the app has a receiver of its own. And a Pixel kept a lone retry back for
over 31 minutes, so the app sets an alarm: after 2, 4, 8 minutes, then hourly.

Android 10 and 16 were only tried in Robolectric, on the computer. Nobody has
listened to TalkBack yet. Every button has a name and is at least 48 dp high.
The scanner read drawn codes, but no camera has looked at paper yet.
In the slowest case above the phone was awake and charging. Deep sleep was
not tried.

## Bluetooth keyboard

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

1. Make the upload key and keep it. The build here is unsigned on purpose.
2. Finish the identity check of the Google developer account.
3. Make the app record `app.typing1994.phone` in the Play Console.
4. Make the Firebase project for pushes, and put `google-services.json` beside
   `app/build.gradle.kts`. Git ignores it.
5. Hold the phone over a car door label, a shelf code and an invitation.
6. Ask speakers to read the words. All 19 translations are unreviewed, and the
   app says "draft" for them.
