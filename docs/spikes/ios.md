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
- **The lock screen speaks the language of the phone.** The screen tests give a language only to the app, so the lock screen in their pictures is in the language of the simulator. On a simulator that is set to Arabic it was Arabic and ran from right to left (January 1, 2027).
- **The app reads no old screen with the camera.** The place for such a reader and the package `OldScreen` were taken out on January 1, 2027, because typing into a real old computer is not part of the product.

## The seven promises

Both apps keep the same seven, and both hold them in the same way.

| | Promise | Where |
|---|---|---|
| A | One function says what is known about an entry. Form, list, history and lock screen all ask it. Only an answer to `read_job` proves Saved or Undone. Everything else is a hint. See "One book" below. | `Station.said`, `Book.swift` |
| B | Saved needs the receipt of this very entry: its number, its kind and its place. Every sent box stands there once with these exact words, and in a new record no other box is filled. In the file every letter counts. Only for what stood on the screen does a box with a pattern or a number rule allow for signs and leading zeros. One function decides it for the form, the list, the lock screen, the history and the disk. | `Proof.swift`, `Letters.swift` |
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

### One book

Everything that is heard about an entry goes through one class, `Book`, and everything about the right to see goes through `Right`. Both apps follow rules 1 to 19 of `docs/plan/CONTRACT.md`, with the times of `packages/contract/clocks.json`. In one line each:

- Only an answer to `read_job` proves Saved. What disturbs the entry after the question went out makes that answer late, and then the phone asks again.
- The first late answer about an entry is asked again at once. From the second in a row on the next question waits: half a second, then twice as long each time, at most 30 seconds. An answer in its time, or a tap on "Try again", begins from the start.
- A wait stands still while the app is away, and it is never longer than it is: half a second after the first question that broke, 30 seconds at most. That holds for a question that broke before, while the app was away, and a moment after it came back.
- The app can leave the screen while it still comes back, and the other way round. After every wait it looks whether that is still true, and that somebody looks is known before anything goes out.
- An entry that the shop had and then forgot goes once more when the person taps "Try again", with the same number. The app always asks first whether it may be typed twice: the machine can have typed it before the shop forgot it, whatever this phone heard last. The same holds when an answer comes to something from before the "no such number": it says nothing about the state, but the shop once had the entry. So the app stops sending it by itself and asks, until the shop has taken it again. Such an answer is also a reason for one question to the shop, because the shop can have taken a slow first send after it said so. This holds for every old answer, also when the person said yes before. Only a tap on the question lets the entry go: to open the row, to look again, a new line, a start of the app and a send in the background do not. "Keep mine" is itself the yes, because the person sees both versions: it goes again under the same number only with a tap, with the version and the hash that stand on the screen. A forgotten undo goes once more too, after the person saw what would go now.
- "No such number" draws a line. What was asked or sent before that answer says nothing about the entry any more, also not "saved". Only its rights count.
- When the line breaks, its last old screen goes away. The next line brings the whole screen again.
- A line owes a picture when it opens and when the phone asks for one. After 8 seconds without it the line is given up, and a picture that comes later does not count, also when the phone slept with its timers.
- A no of the door counts also when it comes late. Only the word about the line of now does not change with it.
- The list keeps the last 40 entries. An older one goes only when it is surely saved or surely undone. Every other one stays until the person has done something with it, or until the shop says how it ended.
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

- The iPhone app is not offered on a Mac. There a lid could close without a word to the app, and nobody tried what it shows after that.
- Only pictures carry an `eventNo`. So a new line whose first picture is as old as the last picture that the phone saw still confirms the right, also when a message about an entry came in between.
- A line that opened and ended before its first picture makes an answer on its way late too. The entry then shows an older time of "Saved at" until the next answer, and that time is true.
- A doubt ("could not tell") that a full phone could not write down is lost when the app is closed. "Saved at" stays true by its time.
- The system keeps nothing of a form: no screen of the app asks it to. The app keeps what the person wrote itself.
- On the lock screen Saved and Undone stand with the time of the proof. The app does not say Saved without an answer of the shop. While the app is closed nobody asks, so the lock screen says Saved only after the app was opened again. There is no push from the server yet.

`RightsTests` walks rights that go up, a picture with lower ones, a no, a no while the door is being asked, another person in the same shop, restarts, late and damaged answers, failed writes, undo and two shops, in any order. On January 1, 2027, 3,000 of these walks broke nothing. CI takes 300. `ConfirmTests` holds what may confirm the right, `BackTests` holds the phone that comes back from no network, a sleep or a no, `PersonTests` holds the record that is being changed, the half typed words and the undos over a restart, and `BookTests` holds the class alone. `ChangedTests` asks the reader about 5,000 messages that a small change made odd, and it answers like the website.

Two more walks come from an independent reviewer, with a shop and a judge of their own: `ReviewWalkTests`, and `ReviewAgainWalkTests` with a shop that forgets entries, a person who sends them again and the app that comes and goes. That one runs twice, the second time with a shop that says no to some entries and old answers that also come after the person's yes. Seven seeds are known where the judge is stricter than the rules, and the app does what the rules say:

| Seed | Walk | Why | Traced by |
|---|---|---|---|
| 201326, 202859 | first | An older picture on an open line is a word of that line too | the reviewer |
| 100870 | second | The same | the reviewer |
| 301351, 301720 | second | The same. The time of the right starts again with exactly that picture | us |
| 100225 | first | The app gave up a line that never brought its first picture. That line ended too, so the answer on its way is late, and the time of the proof before it stays. The judge counts only a line that had a picture | us |
| 200552, about 1 run in 16 | first | The phone asked while it knew the rights 2, and another answer named the rights 3 before its own came. So its own is late, and the time of the proof before it stays. The judge counts a question from the moment when it reaches the shop, and there it came after | us |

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

`packages/contract/stories` holds receipts, previews, odd messages, random days and stories that every client answers in the same way, and `apps/stories.json` two more of the phones. `StoryTests` plays all 171 with the real storage, line and form, on a clock that the test moves. `ReceiptTableTests` asks about each receipt. Both count the cases, and a word or a step that they do not know is an error.

One story is not for the phones: they ask before they join another shop and delete the entries of the shop before, so nobody can look at such an entry later. The test proves the question and the deletion, and prints the reason.

On the first app of December 31, these old faults were put back one at a time, and the random days failed each time: an answer from before the first picture stays, the receipt of another job, a box twice, a box too many, "goes again" counts as never sent, "waiting" counts what went out, no place taken for a try.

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

## No button moves by itself

Tests on GitHub pressed "Add another" where "Receipt" had stood: the full answer came, the panel grew by "Undo" and a line, and everything above it went up. So the buttons of an answer stand at the foot in places that are kept from the first moment: the big ones, then one quiet row with "Receipt" at its start and "Undo" or "Delete" at its end. The words are in the part above, which can be moved by hand when they are long. A finger that went down before the buttons changed presses nothing. `Places` holds the places before and after every change between all pairs of states, in large letters, long words and from right to left.

## A question is read first

A question after which something is typed again, put back or deleted takes no answer before it was read for one second. Only pictures that were really drawn count, and a gap between two counts for at most 50 ms, so the second does not go by while the app stands still. The button is switched off until then: a tap that comes early, or a finger that went down early and stays, does nothing. Before this, such a tap answered at once. It is the same for both apps (`ReadFirst`).

The system keeps a button that is switched off only in an alert. A confirmation dialog throws it away and puts an "OK" there. So these questions are alerts. Two screen tests stop the app for 7 seconds when the question comes and then tap once, twice and for 7 seconds.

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

**Not explained:** once, on GitHub, the cover stood there for about 28 seconds after the return. Nothing here came near that. The table above is a simulator on a Mac.

**On a real iPhone 17 Pro with iOS 27.2.1** (`test_home_and_back_on_a_real_phone`, run by hand, January 1, 2027): home and back five times, with the disk answering and with the disk held up in turn. The cover came off each time. Two of them were measured, one of each kind: the app had it off 0.02 s after iOS said active, and a picture of the screen was without it at 0.45 to 0.47 s, which includes the time of taking the picture.

The two pictures that iOS keeps, light and dark, were copied out of the app's own folder on that phone right after it was left with a customer's name in the form. Each is one plain colour with only the app's name in the middle: 197,706 of 198,112 blocks are plain. `apps/ios/kept.py` reads such files.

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

**A cause of this one is found, and it was the app.** The same failure came on `main`, in `test_an_empty_battery_is_said_while_an_entry_waits`, and a recording shows it. Whether the earlier one had the same cause is not known: the test of Save waits for the picture first. After a start in a shop that the phone had already, the form stood at the top. Then the first picture of the old program came in above it and pushed every box down by 172 points. The tap for the name landed on the old screen and opened the whole picture, so no keyboard came. Now these things hold, and `test_the_boxes_stay_where_they_are_when_the_first_picture_comes` and `test_the_last_boxes_stay_where_they_are_when_the_line_over_save_goes` look at them:

- The place of the old screen stands there dark and in its full size from the first frame, as long as a picture can still come. It stays when the line is lost. It comes and goes only with something that the person did.
- The line over Save keeps its place when it goes by itself.
- What was half written before the app was closed comes back before the door is asked, so no box comes up under the finger a minute later.
- **Still moving by itself:** a record that is being changed loses the shop's values when the right to see them was not confirmed for 30 seconds, and the boxes that hold nothing of the person go with them.

**A third one, the test tool's:** after a return from the pulled down page of iOS, the tap on Close of the settings page sometimes makes XCTest wait 60 seconds for an animation that never reports its end. The test goes on and passes. The cover is not the reason, because it also happens without one:

| Loop of settings, page of iOS, back, Close | Rounds until the first wait |
|---|---:|
| With the cover of today | 7 |
| With the cover before its last change | 12 |
| Without any cover | 12 |
| With the cover of today, but without the page of iOS | none in 30 |

Which animation it is was not looked at, and nothing was changed for it.

## What only a real phone can show

Seen on a real iPhone 17 Pro with iOS 27.2.1, 13 screen tests inside the app, against the test server on the phone. They ran on the commit `274b9250`, before the rules in "One book". The cover above was seen there too. **Not seen there yet:** the page of notifications over the app, the list of last apps, the lock screen, the camera, a push.

| State | Simulator | Real phone |
|---|---|---|
| App on the screen, away, back | tested | seen, see "The cover" |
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
