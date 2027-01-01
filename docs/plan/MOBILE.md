# Phone apps: iPhone and Android

Written 2026-12-30 19:05 EST. From documents and code pages only. Nothing was run on a phone yet.

## The answer
We build both, beside the web app. The web app must do the whole job alone. The apps do what a web page cannot.

## Taken out: typing into the real old computer
The product does not do this, and we do not claim it. The last check of the camera reader and the keyboard part still found a wrong letter that was read as certain, in a drawn picture. So no app reads an old screen and types into it, and the bridge is not built. Everything below about the real computer, the camera reader and the bridge is the plan of Dec 30, kept as a record. The phone form, scanning, sending later and the lock screen stay.

## The one new promise (plan of Dec 30, taken out)
**"Point your phone at the shop's old computer. It types."**
The camera reads the old screen. The phone acts as a keyboard and types the job. Nothing is installed on the old computer.

It gives a shop a way in on day one, before it moves its program to AWS.

## What the apps do
1. **Read the real screen.** Our own Rust reader straightens the picture, cuts it into 80 by 25 boxes and matches the letter shapes. It needs several equal frames and stops on any doubt.
2. **Type on the real computer.** Android by Bluetooth on phones that allow it. iPhone through a small bridge. Direct iPhone Bluetooth is a tested extra, because the way in is not documented by Apple.
3. **The bridge.** A small ESP32 board plugged into the old keyboard port. Our own Bluetooth service, so both phones use only official functions.
4. **"1994 is typing..." on the lock screen** (each program's own year, in the phone's language). iPhone Live Activity and Android 16 Live Update, sent from Lambda.
5. **Scan.** Car number (VIN) or barcode into the form. The VIN check digit must pass.
6. **No signal.** A job for the AWS copy goes out when the signal returns. Which closed states work (background, closed by the phone, closed by the person, after a restart) is tested per phone, and we claim only those. Same job number, so no doubles. A job typed on the real old computer is never sent to AWS later, because that would put one sale in two books.
7. **Later, if time:** NFC tag on a car opens its record; voice.

## Honest words
- On the real computer we cannot see the file. The phone says **"Read back on the screen"**, never "Saved".
- Never say first. Other projects already join a camera with typing.
- Name the phones we tested, no others.

## Languages
Rust core (the same driver as the server and the browser, plus the grid reader), joined to **Swift** (iPhone) and **Kotlin** (Android) with UniFFI 0.33. **C++** on the bridge board.
Traps: generated Swift code goes in its own Swift 5-mode target; no async callbacks across the join.

## AWS
Same Amplify sign-in, same database functions, same job contract, over HTTPS. No service secrets inside the apps. All words come from the same language list as the web. One small Lambda sends the lock-screen updates straight to Apple and to Google. Keys live in Secrets Manager.

## Leave out
A DOS emulator inside the iPhone app, a controllable live DOS screen in the app (Apple rule 4.2.7), App Store and Play Store releases, App Clip.

## Tests before we promise anything (1, 2 and 6 start at once; the rest when their parts or keys arrive)
| # | Test | Pass | If not |
|---|---|---|---|
| 1 | Camera reads the 1994 screen, flat screen first, then an old tube screen | 20 clear frames, all 2,000 cells right in each; "not sure" counts as a miss. Glare, movement and flicker tested apart, where it must say "not sure" before any wrong key | Flat screens only, and say so |
| 2 | Android types into DOSBox on Windows | 500 keys, 0 lost | Bridge for Android too |
| 3 | iPhone types directly | 500 keys, 0 lost | Bridge only |
| 4 | Bridge into a real old keyboard port | 500 keys, 0 lost | USB bridge to a Windows PC |
| 5 | One lock-screen update from Lambda | Shows on a locked iPhone | Normal notification |
| 6 | Swift 6 and Kotlin release build of a tiny Rust sample | Release builds run | Pin an older UniFFI |

Old computer mode counts only when one camera and one keyboard route work together on the same equipment. If no pair works, that mode is dropped and the apps keep the form, line, scan and lock screen. Record flat and tube screens, Android, iPhone and bridge apart.

## Dates (latest)
- Thu Dec 31: Google identity check starts.
- Sat Jan 2: tests 1, 2, 6 done. App record and push key made. First inside TestFlight build, sign-in only.
- **Mon Jan 4: first outside build goes to Apple's beta review.** Usually about a day, sometimes 3 to 4 working days.
- Fri Jan 8: send again if refused.
- Sun Jan 10: final signed Android file on GitHub Releases.
- **Mon Jan 11: cut line.** No approved link means every iPhone download claim comes out.
