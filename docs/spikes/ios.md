# The iPhone app: how it is made and what is measured

Native SwiftUI, Swift 6, iOS 18 and later, made with Xcode 27.2. The project is text: `apps/ios/project.yml` (XcodeGen 2.45.4).

| Part | Where |
|---|---|
| Contract, rules, line, words, colours, old letters | `apps/ios/Kit` (Swift package, no screen needed for its tests) |
| Screens, background send, Keychain, lock screen | `apps/ios/App`, `Shared`, `Widget` |
| Tests on a simulator with a small contract server | `apps/ios/UITests` |
| The list of words, made from the web's list | `apps/ios/words/build.py` |

## Run it

```
cd apps/ios
swift test --package-path Kit
xcodegen
xcodebuild -project Typing1994.xcodeproj -scheme Typing1994 -destination 'platform=iOS Simulator,name=iPhone 17' test
```

The address of the old computer and of the web page (`SITE_URL`, whose links can invite) are build settings: `Config.xcconfig` holds empty values and reads `Local.xcconfig`, which git does not see.
With no address the app says "The old computer is not connected yet" and keeps the entries on the phone.

On GitHub the screen tests have their own file, `.github/workflows/ios-screens.yml`. They are built once and run in four parts beside each other (`apps/ios/screens.py`). The last part runs every test that no other part names, and a part fails when it did not run all of its tests. The first run on GitHub was one job of 10 minutes. The app started for the first time after 7 minutes and 26 seconds, and the time was over in the second test.

## Decisions

- **The line is SQLite, not SwiftData.** The number of an entry, its body and its place must be written in one step before Save answers, and a deletion must take the bytes off the disk (`secure_delete`, `VACUUM`). SwiftData gives no control over either.
- **Send later is a background URLSession, not BGTask.** It only wakes the app. When there is a signal the system knocks at the gate, with a GET that carries no key and no word of an entry. Then the app sends the job itself, with the key that it reads from the keychain into memory. Nothing is written to a file for the system to send. A BGTask runs when the system likes. One job at a time goes out, and the next one only after the answer of the one before. A shop that is over orders no wake, and before the phone was unlocked once nothing is read and nothing is taken away.
- **An unknown outcome stays unknown.** The line writes down "sent" before the first send. After a lost or unclear answer the app says "Could not tell" and asks again with the same number. "Saved" needs a receipt whose boxes and rows agree with the entry.
- **The app covers itself whenever it is not the active one,** so the picture among the last apps holds no words of a customer. The keyboard is a window of the system and stays visible over the cover.
- **The cover goes before the app does anything else.** See "The cover" below.
- **The app opens no shop by itself, and an invitation joins nothing by itself.** A yes on one screen is needed. A scan for a box cannot join: the code does not get the invitation.
- **The lock screen is driven by the app for now.** It moves on only while the app runs. After 120 seconds without news it says that the state is old. The state it takes (`id, kind, state, stateVersion, queuePosition, rev`) is ready for a push, and an older `stateVersion` is ignored.
- **The app reads no old screen with the camera.** The place for such a reader and the package `OldScreen` were taken out on January 1, 2027, because typing into a real old computer is not part of the product.

## The seven promises

Both apps keep the same seven, and both hold them in the same way.

| | Promise | Where |
|---|---|---|
| A | One function says what is known about an entry. Form, list, history and lock screen all ask it. The highest version stays beside the entry, over a new connection and a restart. While a new snapshot is needed, nothing says Saved. An answer from before the first picture is only for the time being, and it is asked again when the picture leaves the entry out. An answer about an entry on its way ends with the next picture. An undo or a record makes every picture of an older book too old, also when it is heard in a gap. A question that got no answer is asked again after 9 seconds, as long as nobody knows how the entry stands. | `Station.known`, `Station.said` |
| B | Saved needs the receipt of this very entry: its number, its kind, its place, and a revision that the phone has seen. Every sent box stands there once with these exact words, and in a new record no other box is filled. In the file every letter counts. Only for what stood on the screen does a box with a pattern or a number rule allow for signs and leading zeros. One function decides it for the form, the list, the lock screen, the history and the disk. | `Proof.swift`, `Letters.swift` |
| C | What went out once is asked about before it goes again, under the same number. A new number for the same words needs a "not known" from the shop, or a yes to the question that there may be two. A try takes its place before that question, so two taps are one. A refusal after an earlier try counts only when the shop does not know the number. | `Outbox.swift`, `Station.isThere` |
| D | Nothing is taken that cannot be kept. The form keeps the words and says that the phone is full. | `Storage.keep`, `FormModel.hold` |
| E | Draft, open record, search result, history and refused entry carry their shop. The change of shop and all that happens to them is one write. | `Storage.move` |
| F | Three numbers: never left the phone, went out and unknown, refused. All three hold the shop, and a count that fails stops the deletion. "Was it ever sent" and "may it be sent now" are two questions. Only what never went out waits on this phone. | `Storage.atStake` |
| G | A digit of any script becomes the right digit or is refused. | `latinDigits` |

Words that go out again are asked about too, the same way as in `apps/web/src/app/twice.ts`. Each entry knows the first entry with its words and every number they got since. The new number is written beside all of them in the write that keeps the new entry, so before it goes out. When one of these numbers can be in a book, Save sends nothing and asks. Only "Save it again" is a yes, a second tap on Save is not. This holds after a restart and in the next shop. A number that fell out of the list counts as one that can be in.

`PromiseTests` holds one case for each. `RandomTests` walks random days on the real storage: save, change, undo, lost and late answers, old snapshots, a new connection, death after any write, a full phone, joins, ends, wrong receipts of six kinds, a first picture that comes late or leaves an entry out, a record that somebody else takes back, an end while an entry waits to go again, two taps on Try again, and drafts. A small shop in the test is the truth, and the promises are checked after every step. 60 days run with every test run, and three more for the rarest cases. More of them, or one of them with every step:

```
RUNS=10000 FIRST=1 swift test --package-path apps/ios/Kit --filter RandomTests
RUNS=1 FIRST=77 TALK=1 swift test --package-path apps/ios/Kit --filter RandomTests
```

2026-12-31: 12,000 fresh days on the last code, 413,726 steps, in 6 copies at once, none failed. A seed walks the same day only as long as the test does not change. These failed first, and the app was changed:

| Seeds | What went wrong | Now |
|---|---|---|
| 187, 292, 356 | A draft written in the middle of a save came back as a second entry | No draft is written while a save runs |
| 16, 37, 52, 150, 175 | Words written in a shop that ended went silently into the next one | The person is asked |
| 27, 52, 53 | A version heard during a gap was forgotten | It is kept beside the entry |
| 89, 146, 174 | An entry that the shop had spoken about still counted as unknown | Any word of the shop settles that |
| 2555, 2774, 3169, 2606, 5928 | A state heard by a full phone was not written down later | It is written with the next word about it |
| 6675 | Death between two tries to undo lost the first wish | One write |
| found in the Android app, seeds 1002228, 1009183 | A state heard by a full phone was not written down when the next picture left the entry out | It is written with the next picture, whatever that one lists |
| found by the full tests on a busy computer | A phone that went offline, or whose person was deleting everything, just as its line opened still sent | Whether it may send is looked up when it sends |
| the same | A state written a moment before the list was read did not show in the list | The list takes the newer one of the two |
| 3838, 3843 | Seen once, on a busy computer, and not again: a version that was heard was missing. Two gaps in the code can do that, and each has a test of its own | Every answer leaves its version beside the entry, also one that is asked again and one that comes before the list was read |

Seeds 2973, 3419, 8572 and 9310 failed only with many copies at once: the test looked before the last write was done. It now waits for that write up to two seconds, and one that never comes still fails.

A second look at the web's late faults found four more, each with a test of its own in `PromiseTests`: a slow failure of the door opened a shop that was over, two taps on undo made two jobs, "Keep mine" could be written twice, and an answer from book version 0 was still believed in a later book.

Seeds 528, 4064, 4646, 5835 and 9554 were mistakes of the test's own shop.

### One book of proofs

Everything that is heard about an entry goes through one class, `Proofs`: a picture, a message, a read, a search, a message for the lock screen. It keeps the highest version, the state, the rights under which it was heard, and a mark when two different things were said under one version. The phone keeps the same facts on the disk, so a restart forgets nothing. `packages/contract` and `docs/plan/CONTRACT.md` hold the rules.

- The number of the rights only goes up. What was read under older rights leaves the screen and the disk first, and the new answer is shown after that.
- Two different states under one version are unclear until a higher version comes, also under newer rights.
- An answer to a question from before the newest word about the entry says nothing. `WordCount` counts these words, and the question goes out again.
- A state counts also when the receipt beside it is missing, too large or damaged.
- "No such job" from the shop ends the history of a number. It can begin again at version 1.
- After every wait the entry is read again before something is done with it.

`RightsTests` walks rights that go up, restarts, late and damaged answers, failed writes, undo and two shops in any order. 3,000 walks, none failed (January 1, 2027). On the code before, the same walks fail. `ChangedTests` asks the reader about 5,000 messages that a small change made odd, and it answers like the website.

### One story, one answer

`packages/contract/stories` holds receipts, previews and stories that every client answers in the same way. `ReceiptTableTests` asks the form, the list, the lock screen and the disk about each receipt. `StoryTests` plays each story with the real storage, line and form, on a clock that the test moves. Both count the cases, and a word that they do not know is an error.

- One story is not for the phones: they ask before they join another shop and delete the entries of the shop before, so nobody can look at such an entry later. The test proves the question and the deletion, and prints the reason.
- One question in the story "refused for good, and then the first send arrives after all" is not asked here. The picture just before it had told the phone the same state. The test prints that too.
- The stories found one fault: the app said "Waiting on this phone" about an entry that was already on its way, until something else happened. Now it is said at the moment it goes. When the network goes away before that, the entry waits again.

These old faults were put back one at a time, and the random days failed each time: an answer from before the first picture stays, the receipt of another job, a box twice, a box too many, "goes again" counts as never sent, "waiting" counts what went out, no place taken for a try.

### Five more faults of the web

| The fault | In this app |
|---|---|
| An undo or a record heard in a gap left older pictures good, so Saved came back | It was here. The same for a saved entry that came with an older book |
| "Undone" was forgotten when the book moved | It was not here: the highest version stays beside the entry |
| An old "checking" stayed after a newer picture without the entry | It was here |
| A question without an answer was never asked again | It was here |
| "Keep mine" that went out before was dropped after a clear no | It was here. An undo is still dropped, because it has no words |

Each has a test in `SameTests` that failed on the code before. After a person clears the form, the phones still ask about the entry before. That is the safer side.

## The keyboard and "Invalid frame dimension"

The warning came from the bar that the system puts over the keyboard (`ToolbarItemGroup(placement: .keyboard)`): one warning with it, none without it, at the moment when the keyboard opens on the name box. No size of ours was wrong. The buttons are now a row of our own above the keyboard. The number of rows of the old screen can also no longer be below 0.

## The cover

Hiding is why it exists. iOS keeps two pictures of the app, for light and for dark, and shows them among the last apps. A screen test opens these very files: only the name of the app may stand in them. It turns red without the cover, and also when the cover comes one second late.

At the return there are two pauses:

1. **Until iOS tells the app that it is active.** The cover stands there, and the app cannot change that.
2. **From that word until the cover is off the screen.** This one is the app's. iOS draws a change only when the main thread is done with its turn, so the app draws this one at once.

| Measured | Pause 1 | Pause 2 |
|---|---:|---:|
| Release build, simulator, no test tool, 10 returns from the pulled down page of iOS | 0.81 to 0.83 s | 3 to 5 ms |
| The same, 10 returns from another app | 0.42 to 0.44 s | 3 to 4 ms |
| Debug build, slow cores, test tool, before the repair, 4 returns | 0.9 to 6.9 s | once at least 4.7 s, else 0.3 s or less |

Pause 2 ends when the app has given the change to the system. In the screen test the first picture without the cover was there 0.1 to 0.2 seconds after the word of iOS, and 0.5 seconds on slow cores.

The screen test holds up the main thread right after that word, until it has looked at the screen. Without drawing at once it is red, and also when the app does something for 8 seconds first. It judges only pause 2, with 5 seconds as the limit. Pause 1 is written into the log and not judged.

On slow cores the main thread also stood still for up to 27 seconds when the keyboard opened for the first time. The stacks that were looked at showed iOS and the test tool there, and 0 to 3 in 100 of the samples were the app's own functions.

**Not explained:** once, on GitHub, the cover stood there for about 28 seconds after the return. Nothing here came near that. All of this is a simulator on a Mac. Nobody has timed a real iPhone yet.

## Save and the keyboard

Now and then every tap after Save took 60 seconds in the screen tests. XCTest counts the animations that the system begins and ends, and waits up to 60 seconds for a missing end. The app did not freeze: its main thread was idle and it answered.

The animation that never reported its end was the slide of the keyboard at Save, while the bar with Save and the boxes gave way to the answer. In the run that was looked at, 14 began, 13 ended, and no layer moved any more.

One loop of Save on a simulator with slow cores, for each way. A loop stops at its first wait.

| At Save | Loops | Rounds | Waits of 60 s |
|---|---:|---:|---:|
| As it was | 1 | 25 | 1 |
| The answer waits until the keyboard is gone | 1 | 23 | 1 |
| **The keyboard goes at once, without its slide** | 2 | 122 | 0 |

Two more loops broke off with another error while other builds ran beside them: 7 rounds of the first way and 1 of the third. They count as neither. Before the change the loops had 1 wait in about 24 rounds. 122 rounds without one by luck have a chance of about 0.6 in 100.

So the keyboard goes at Save without its slide. No test waits longer or skips a look.

**Still open:** once, on GitHub, the test that joins a shop by a typed code stood still after the tap on the code box. It was never seen again in 4 loops on slow cores, and there is no stack of it, so its cause is not known. One thing gives the same picture: with the system's privacy service (`tccd`) stopped for 20 seconds, the keyboard's own queue stood still at that tap. `screens.py` writes down the stack of the app if it happens again.

It happened a second time on GitHub, at the first tap on the name box in the test of Save: the app answered every question, and no box got the keyboard. The tests now wait until the app says that the box is being written in, before they type. That makes the failure clear. It does not cure it.

**A third one, the test tool's:** after a return from the pulled down page of iOS, the tap on Close of the settings page sometimes makes XCTest wait 60 seconds for an animation that never reports its end. The test goes on and passes. The cover is not the reason, because it also happens without one:

| Loop of settings, page of iOS, back, Close | Rounds until the first wait |
|---|---:|
| With the cover of today | 7 |
| With the cover before its last change | 12 |
| Without any cover | 12 |
| With the cover of today, but without the page of iOS | none in 30 |

Which animation it is was not looked at, and nothing was changed for it.

## What only a real phone can show

| State | Simulator | Real phone |
|---|---|---|
| App on the screen, away, back | tested | to do |
| Server not reachable, app away, server back: the entry goes out | tested | to do, also with a locked phone and in flight mode |
| The system closes the app, then sends and wakes it | not tested | to do |
| The person closes the app by hand: iOS sends nothing until the next start | from Apple's documents, not tested | to do |
| Lock screen and Dynamic Island | seen, driven by the app | to do, and pushes after the owner's key |
| Camera: VIN, barcode, our QR label | only the rules and typed codes. A simulator has no camera | to do |
| Haptics, VoiceOver by ear | not possible | to do |

## Privacy: what "Delete everything" reaches

The shop on the server first, for every key that this phone still has, also when the phone thinks that the shop is over: its clock can be wrong, and the server can have moved the time. The server's own "over" counts as done. If the server cannot be reached, nothing is deleted and the app says so. Then the line, refused entries, entries waiting to be read back, receipts, last entries, the draft, the number of the phone, the key in the Keychain, the lock screen and the files of the background send. One test looks at the memory and the disk of the Kit, and one looks into every file the system keeps for the app. Both first prove that the words were there.

## Invitations

The QR code holds `https://<our site>/join#<token>` (points 43 and 48 of `docs/plan/DATABASE.md`). The token has 20 to 200 letters: A to Z, a to z, 0 to 9, `_` and `-`, as in the Android app. A code typed by hand is only the token. A link of another host, without https, or without a whole token is not an invitation, and the app says so. With no `SITE_URL` in the build no link can invite.

A link does not open the app yet. For universal links ([Apple's page](https://developer.apple.com/documentation/xcode/supporting-associated-domains)) these are needed:

1. The final address of the site, and the app's bundle id and team from the owner.
2. The Associated Domains capability in the app: `applinks:<our site>`. It needs the owner's signing.
3. A file `https://<our site>/.well-known/apple-app-site-association`, without an extension, with a valid certificate and no redirect. It names `<app identifier prefix>.<bundle id>` and only the path `/join`.
4. In the app one function that gets the link and hands it to the same check and the same question. Nothing else may read it.
5. Time and a real phone: Apple's servers ask for the file within 24 hours, and phones look for changes about once a week.

## Asked of the backend

1. `join_guest_shop {invitation}` answers a `GuestShop`. `inspect_invitation` stands in the contract too: it uses nothing up and tells the name of the shop. The app does not call it yet, so its question shows no name.
2. `end_guest_shop` and `end_guest_session` in a migration. Both stand in the contract and the app calls them, but only spike 2e has one of them as SQL.
3. The name of a shop in `GuestShop`. Until then the app shows the last four letters of its number.
4. The learned form of a program. The app carries a copy of programs/sccv/form.json, and a test fails when the two files differ. The number of a new customer is not sent: the machine has to find the next free one. The savings group is not sent either: the database fills it in as N.
5. The push payload of the lock screen, in CONTRACT.md.
6. `delete_my_account`, when there is a sign-in.
