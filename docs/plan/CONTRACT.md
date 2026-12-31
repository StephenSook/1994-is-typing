# The contract between backend and frontend

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

The types live in `packages/contract/src/index.ts`, with run-time checks. The same types in Rust live in `packages/contract/rust/`. Both read the same example files in `packages/contract/recorded/`.

Task 1 writes `packages/contract/src/index.ts`, with zod checks at run time, and the same types in Rust with shared example files. Recorded events for tests live in `packages/contract/recorded/`. Before any builder starts, lane 1 publishes every shared type with an example value: `Rows`, `BoxAt`, `ScreenError`, `Folder`, `FileError`, `SideChanges`, `Diff`, `BookSource`, `BadByte`, `BadLetter` (lane 3 writes them); `Job`, `Phase`, `Key`, `Mode`, `ScreenEvidence`, `FormMap` with typed fields (lane 4); `GrayImage` as width, height and 8-bit pixels (lane 9). CI compiles one small user of each. For each kind of box there is one example of what was typed, shown, stored and read back, and the small mask language is written down there.

## Rules around it

- First visit: the page calls the database function `open_guest_shop()`. It is the only call that works with no credential at all. It makes one private guest shop and returns its number and a private guest credential. Every later guest call carries that credential and works when Amplify sign-in is down. A shop number alone opens nothing. How the database receives the credential is settled in Task 2e before any other access test: how it travels, how long it lives, how it is ended, and that it opens one shop only. Then `POST /door`. The same guest gets the same shop and machine after a reload. Two different guests never share either.
- A second phone of the same visitor joins with a QR invitation: one use, valid 5 minutes, makes its own session, never shows the first credential. The first visitor can end it.
- Answers of `/door`: 200 `Door`; 202 `DoorStarting` or `DoorWait`; 503 `DoorBusy` (guest); 401 no session and no credential; 403 not your shop; 429 too many.
- `POST /cut` gives back a number. `GET /cut/<number>` on the Gatekeeper answers asked, stopped, starting or ready. It does not need the machine's own connection. Only its "stopped" plays the power-cut sound. Only the visitor's own guest machine can be cut.
- Machine ports: 8080 live socket, 9000 AWS hooks (never in a visitor's key).
- A saved receipt proves what happened at its own revision. It does not prove that the record is still in today's book; only the record itself in `records` at `headRev` does that, because a later change at the desk can remove it.
