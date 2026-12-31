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
- An answer that nobody can read is read back before anything is sent again.
- An entry of one shop never goes to another shop.
- The shop of an entry is written down before the first send. A "No" to sending older entries to a joined shop is stored in the same step as the new shop. They stay on the phone until the person sends them or throws them away.
- An answer that nobody can read is "Could not tell". The app asks again with the same number, and a line with such an entry waits for it.
- On Android 13 and later the picture among the last apps is empty (`setRecentsScreenshotEnabled(false)`). On Android 10 to 12 it still shows the form. The only other way there is `FLAG_SECURE`, and that also blocks normal screenshots, so it is not used.
- An answer longer than 1 MB is thrown away unread. It tells nothing about an entry.
- A scan for a box can never join a shop. An invitation waits for a tap, and
  nothing is asked over the network before that tap.
- The key of the shop is sealed with a key in the safe of the phone.
- "Delete my account" empties the line, refused and unread entries, receipts,
  drafts, the number of the phone, the sealed key, waiting work and the lock
  screen. The next entry carries a new phone number of its own.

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
