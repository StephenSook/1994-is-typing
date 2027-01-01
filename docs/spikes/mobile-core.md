# The shared core for both phones

`crates/mobile` is one Rust library for iPhone and Android. It reads an old screen from a grey picture, and it types one job with care. The apps do not use it yet. The old computer mode stays hidden until a real camera and a real keyboard route have worked together.

## Build it

| Command | What you get |
|---|---|
| `./scripts/mobile-core ios` | An xcframework for iPhone and simulator, and the Swift side, in `apps/ios/OldScreen/build/` |
| `./scripts/mobile-core android` | The `.so` for arm64 and x86_64, and the Kotlin side, in `apps/android/oldscreen/build-core/` |
| `./scripts/mobile-core test-ios` | The Swift test in release mode on a simulator |
| `./scripts/mobile-core host test-host` | The Kotlin test on this computer |
| `./scripts/mobile-core test-android` | The Kotlin test in release mode. It needs `ANDROID_SERIAL=emulator-...` and never takes a real phone |

It needs the Rust targets of both phones, `cargo-ndk` 4.1.2, NDK 28.2.13676358 and JDK 21. UniFFI is fixed at 0.33.0 and JNA at 5.19.1. What it builds is not in git. Both apps build without it.

## How an app uses it

1. Make a `ScreenReader` with the table of the shop, its hash and the letters of the shop.
2. Give it each picture with a time that goes up. It answers with a screen, or with the cells it is not sure of.
3. Give each answer to the `Session`, also the unsure ones.
4. On `Send`, send that one key. Then call `start_again` on the reader.
5. If the key did not go out, or only a part of it, call `key_failed` on the session. That session is over. Never go on with it after a broken connection, also not after a person looked. A lost Enter cannot always be seen, and the next value would go into the same box.
6. `NeedsPerson` and `ReadBack` are ends. Nothing is typed after them, and nothing starts a second try by itself.

No app joins the keyboard and the session yet. Rule 5 is a rule for the one who builds that.

**The camera.** Until the first `start_again` a person may still aim the phone: the reader says `Moved` once and finds the screen again. After that its position is fixed. If the camera moves after a key, the session stops with `CameraMoved`. A new reader counts as a moved camera too. If it moves after `start_again` but before the first key, make a new reader and keep the same camera clock.

**The record may already be there.** `MayAlreadyBeThere` comes when the old program shows every value again, but on a screen that this core does not know. Tell the person: "The record may already be there. Look for it in the old program before you type it again." The core accepts two screens as read back: the form as the map knows it, and that form with commands in place of its help line, as S.C.C.V. shows them. Any other program that adds a counter or another heading ends here, after the save.

## The one gate for keys

Only `gate.rs` can make a key, and the type of the key says so. One key needs one new screen that stood still for five looks. The gate refuses when it sees one of these:

- a question that this key does not answer, also one that the map knows from another step
- a danger word anywhere on the screen, also inside a box
- a missing title, or an earlier box that shows something else, while the form is filled
- a line that changed and does not belong to the step

A false stop is possible and safe. A customer whose name holds a danger word needs a person. A program that always shows its delete key in the menu does not work with this mode.

## Maps that are refused

Each key on the way to the form needs its own `waitFor` words. Without them the session does not start, and the reason names the program and the key, like `alankar pathKeys[1] needs a waitFor cue`. The learner writes such words only for the first key of a menu. So a learned map that needs more than one key in a menu is refused here until somebody adds them.

## What is not proven

- This part is switched off. It has never met a real old computer, a real camera or a paired keyboard.

- No picture is from a real camera. All of them are drawn.
- No speed on a phone was measured.
- The test program follows recorded screens of S.C.C.V. and its source. It is not the real program.
- The x86_64 library was built and its header was checked. It did not run.
- A screen that the program shows for the first time has no print to compare with. It must show the words of the step, and no question or danger word. No customer value is typed on it. After an answered question the old form stays in force, and a new line outside the boxes stops the keys.
- The camera sees no cursor. One text can go into a wrong box before the next look sees it. The save key is not pressed then.
