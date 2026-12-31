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

The address of the old computer is a build setting: `Config.xcconfig` holds empty values and reads `Local.xcconfig`, which git does not see.
With no address the app says "The old computer is not connected yet" and keeps the entries on the phone.

## Decisions

- **The line is SQLite, not SwiftData.** The number of an entry, its body and its place must be written in one step before Save answers, and a deletion must take the bytes off the disk (`secure_delete`, `VACUUM`). SwiftData gives no control over either.
- **Send later is a background URLSession, not BGTask.** The system sends when there is a signal. A BGTask runs when the system likes. One job at a time goes out, from a file. The next one goes only after the answer of the one before.
- **The app opens no shop by itself, and an invitation joins nothing by itself.** A yes on one screen is needed. A scan for a box cannot join: the code does not get the invitation.
- **The lock screen is driven by the app for now.** It moves on only while the app runs. After 120 seconds without news it says that the state is old. The state it takes (`id, kind, state, stateVersion, queuePosition, rev`) is ready for a push, and an older `stateVersion` is ignored.
- **The camera reader has a place and no pretence:** `Kit/Sources/Kit/Shop/ScreenReading.swift` is only a protocol for `crates/eye` through UniFFI.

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

The shop on the server first. If the server cannot be reached, nothing is deleted and the app says so. Then the line, refused entries, entries waiting to be read back, receipts, last entries, the draft, the number of the phone, the key in the Keychain, the lock screen and the files of the background send. One test looks at the memory and the disk of the Kit, and one looks into every file the system keeps for the app. Both first prove that the words were there.

## Asked of the backend

1. `join_shop {invitation}` answers a `GuestShop`. A call before it that uses nothing and tells the name of the shop, so that the question can show it.
2. `end_guest_session {guest_credential}` in the contract. It exists only in spike 2e.
3. The name of a shop in `GuestShop`. Until then the app shows the last four letters of its number.
4. The learned form of a program. The app carries a copy of programs/sccv/form.json, and a test fails when the two files differ. The number of a new customer is not sent: the machine has to find the next free one. The savings group is always sent as N.
5. The push payload of the lock screen, in CONTRACT.md.
6. `delete_my_account`, when there is a sign-in.
