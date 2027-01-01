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
2. Start a `Session` with the map, the job and the exact pictures of this program (see below).
3. Give the reader each picture with a time that goes up. It answers with a screen, or with the cells it is not sure of. Each answer says which reader, which run and which time it comes from.
4. Give each answer to the `Session`, also the unsure ones. `OldPicture` means that this answer came too late. It changed nothing.
5. On `Send`, send that one key. When the keyboard said that the key is up again, call `key_sent` with the time, by the clock of the pictures. Then call `start_again` on the reader. Only pictures taken after that time count. Before the call none does.
6. If the key did not go out, or only a part of it, call `key_failed` on the session. That session is over. Never go on with it after a broken connection, also not after a person looked.
7. `NeedsPerson` and `ReadBack` are ends. Nothing is typed after them, and nothing starts a second try by itself.

No app joins the keyboard and the session yet. Rules 5 and 6 are for the one who builds that.

**What a person must be told at setup.** "Put the whole screen in the picture, with a dark edge on all sides. Only one screen may be in the picture. Turn other screens and lamps away. Then do not move the phone." A second lit area in the photo makes the reader say "not sure". It cannot see a second screen that is dark, that touches the first one, or that stands inside it, so an app must show these words. `setup_words` returns them.

**The camera.** Until the first `start_again` a person may still aim the phone: the reader says `Moved` once and finds the screen again. After that its position is fixed. If the camera moves after a key, the session stops with `CameraMoved`. An answer of another reader, clear or not, counts as a moved camera too. A preview that types nothing calls `count_again` after a pause, so that it stays movable.

## One step, one exact screen

Before the first key the session makes one list of steps from the map, the job and the pictures. Each step has one key and one whole expected screen: every letter and every colour. Only two things may differ: what this job typed into its boxes, and the places that the map names in `masked_cells`. There is no second way through the list.

Only `gate.rs` can make a key. One key needs one new screen that stood still for five looks and that fits its step in all cells. Everything else gets no key. Most differences get 150 looks to go away. Before the save an unknown question, a letter in a wrong place or a form that was open already stops at once.

The pictures are a JSON list. `at` says the moment:

| `at` | The screen |
|---|---|
| `{"way": 0}` | Before this key of `pathKeys` |
| `"opened"` | The empty form |
| `{"asks": {"answer": 0, "after": "code"}}` | A question before the save, after this box |
| `"filling"` | The form after that question |
| `{"end": 0}` | Before this key of `endKeys`, all boxes filled |
| `{"afterSave": {"answer": 1}}` | A question after the save |
| `{"leave": 0}`, `{"open": 0}` | Before this key of `leaveKeys` or `openRow` |
| `"shown"` | The record, opened again |

Without the whole set nothing starts. The only set so far comes from the recording of S.C.C.V. in `packages/contract/recorded`. Every other program needs its own. Nobody has built a way to record them on a real computer.

**After the save key** only the keys that lead to the read-back are left. For S.C.C.V. there are four, and `keys_after_save` lists them: `N` to "Deseja continuar", Enter on the menu, the number, Enter. An after-save step with a key that adds or saves is refused before the start.

Every doubt after the save key ends in `MayAlreadyBeThere`, also a moved camera and a broken keyboard. Tell the person: "The record may already be there. Look for it in the old program before you type it again." There is one exception. `NotThere` comes only when the old program itself asks whether it may add this very number as a new one.

`ReadBack` needs the whole opened screen, with its commands. One more counter on it is enough to end in `MayAlreadyBeThere`.

## Maps that are refused

- Each key on the way to the form needs its own `waitFor` words, and the picture must show them.
- A box that lies under a masked place, or more than 200 masked cells.
- A question that can come at more than one place, or with more than one key.
- Two steps in a row outside the form with the same screen, because nobody could see whether the first key arrived.

A false stop is possible and safe. Colours that an earlier use left on the screen, a date that no map names, or a customer whose name holds a danger word need a person.

## What is not proven

- This part is switched off. It has never met a real old computer, a real camera or a paired keyboard.
- No picture is from a real camera. All of them are drawn.
- No speed on a phone was measured.
- The test program follows recorded screens of S.C.C.V. and its source. It is not the real program.
- The x86_64 library was built and its header was checked. It did not run.
- The pictures of S.C.C.V. were recorded from an emulator, not from a camera.
- An Enter inside the form can change nothing that a camera sees. If it gets lost or comes late, the next value shows it, and that is before the save.
- The camera sees no cursor. One text can go into a wrong box before the next look sees it. The save key is not pressed then.
