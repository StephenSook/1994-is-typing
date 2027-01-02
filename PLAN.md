# 1994 IS TYPING: Plan & Coordination

> Living status doc for Stephen and Deem. Updated on every task change and pushed to `main`.
> Single source of truth for who is working on what.
> **Small commits. A status change always goes in its own commit.**

**In a hurry?** Open your own list first: [Stephen](STEPHEN_TASKS.md), [Deem](DEEM_TASKS.md). Then come back here for the lanes, the contracts and the open questions.

**Project:** 1994 Is Typing. Small shops still run on one old DOS program on one computer. Staff fill in a short form on their phone, and the old program types it in by itself. The phone says Saved only after a separate check finds the record in the program's own file.

**Team:**
- **Stephen:** frontend and mobile. The phone form, the desk, the 3D room, the look, the languages, the iPhone and Android apps.
- **Deem:** backend. The database, the line, the save rules, the driver, the machine on AWS, the Lambdas.
- **Claude on Stephen's Mac:** builds Stephen's rows. It also owns the foundation, the short tests, the file readers and the old programs. It builds nothing in Deem's folders.

**Event:** AWS Amplify Your Ideas. **Hard deadline: Sat Jan 16, 2027, 2:59 AM ET.** We start publishing **Tue Jan 12, 7 PM ET** and everything is in by **Wed Jan 13, 7 PM ET**.

**Repo:** `github.com/StephenSook/1994-is-typing`, public since Dec 30. A stranger can read every commit, branch name and note, so write them that way.

**The detail is in five files.** Read the one for your row before you start:
[`docs/plan/TASKS.md`](docs/plan/TASKS.md) (every task, with its tests) · [`docs/plan/DATABASE.md`](docs/plan/DATABASE.md) · [`docs/plan/CONTRACT.md`](docs/plan/CONTRACT.md) · [`docs/plan/MACHINES.md`](docs/plan/MACHINES.md) · [`docs/plan/MOBILE.md`](docs/plan/MOBILE.md) · the look: [`docs/look/BRIEF.md`](docs/look/BRIEF.md)

**Legend:** ✅ done · 🟡 in progress · ⬜ not started · ⛔ blocked · ✂️ cut

**A claim goes stale after 4 hours** without a commit. Ask the owner first, then take the row.

---

## Our eight rules

1. The phone may say Saved only when the database says `saved`. Only the function `publish` sets that.
2. No made-up data on any path a visitor can reach. Sample records are invented, typed in through the real path, and marked "sample".
3. The old program is never changed. Its fixed files are hashed before and after every run.
4. A letter we have not proven is not typed. A wrong letter table reads its own mistake back as correct.
5. AI never touches a save. Everything works with the model key empty.
6. If we say it, a file in `docs/` proves it. If it doesn't work yet, the page says "not run yet".
7. We run old programs only inside the emulator, with no internet.
8. AWS spend is $25 for the whole build. The alarm rings at $15. Ask before anything new that costs money.

## Words in this file

| Word | What we mean |
|---|---|
| Book | All the data files of one shop's old program |
| Revision, head | One saved copy of the book. The head is the present one |
| Job | One entry from a phone: add, edit, undo, restore, desk change or import |
| The line | Jobs waiting their turn. One shop types one job at a time |
| Fence | A number that goes up with each new machine. The database refuses an older one |
| Machine | The small AWS computer that runs one shop's old program |
| Driver | The Rust code that looks at the screen and picks the next key |
| Checker | A separate Lambda that reads the stored file itself. The machine is not its own judge |
| Map | Which box on the old screen goes with which box on the phone, and which column in the file |
| Practice copy | The old program running in the visitor's own browser. It says "Saved in this browser", never Saved |
| Recorded events | Example messages in `packages/contract/recorded/`. Screens get built on them before the backend is up |
| Accept (a column) | The row is done when this is true |
| Codes | 7a is a row. H2 is a step only a person can do. D3 is a decision, Q1 an open question |

---

## How one save works

```mermaid
flowchart TD
  P["Phone: tap Save"] --> L["Database: job waits in the line"]
  L --> M["Machine: loads the book, starts the old program"]
  M --> T["Driver: checks the box, types, reads it back, presses save"]
  T --> F["Machine: freezes a copy of the files and stores it"]
  F --> C["Checker: reads that copy itself and compares"]
  C --> D{"All agree?"}
  D -->|yes| S["Database: this copy is the book, job is saved"]
  D -->|no| N["Refused, or could not tell"]
  S --> G["Phone: Saved"]
```

## Who waits on whom

```mermaid
flowchart TD
  ONE["1 repo, contract, CI (Claude)"] --> FIVE["5 database (Deem)"]
  ONE --> SIX["6 driver (Deem)"]
  ONE --> EIGHT["8a checker and Gatekeeper (Deem)"]
  ONE --> NINE["9 phone form (Stephen)"]
  ONE --> TEN["10 desk page (Stephen)"]
  TWO["2a to 2h short tests (Claude)"] --> FIVE
  TWO --> SEVEN["7a machine (Deem)"]
  THREE["3 file and screen readers (Claude)"] --> SIX
  THREE --> EIGHT
  FOUR["4 old programs and maps (Claude)"] --> SIX
  FIVE --> SEVEN
  SIX --> SEVEN
  SEVEN --> FIRST["11a first whole save on the live address, Sun Jan 3"]
  EIGHT --> FIRST
  NINE --> FIRST
  TEN --> FIRST
  FIRST --> LOOK["Stage U, room and look (Stephen)"]
  FIRST --> PLUG["13 pull the plug (Deem)"]
  FIRST --> LEARN["14 learn a program (Claude)"]
  FIRST --> UNDO["17 undo and history (Deem)"]
```

---

## Dates that matter (Eastern)

| Latest by | Must be true |
|---|---|
| Thu Dec 31 | Repo, contract and CI are up. Spending limits are on. 2a, 2b, 2f and 2h run |
| Fri Jan 1 | A real machine starts, takes a key, reads a screen and stores a copy, and the checker reads it |
| **Sat Jan 2** | **Gate A.** Every short test has its answer |
| **Sun Jan 3** | **The first whole save on the live address, as a guest. A second browser finds the record** |
| Mon Jan 4 | A second real phone finds the record. Recovery works |
| Tue Jan 5 | Edits that clash, keyboard hand-over, guests kept apart, practice copy, lost network |
| **Wed Jan 6** | **Gate B.** Ten people on their own phones: 8 finish, 7 can say what happened |
| Fri Jan 8 | Plug counts, learner results, person against machine, undo and restore |
| Sun Jan 10 | Languages, look and extras accepted. Signed Android file |
| Mon Jan 11 | One release candidate with fixed versions. Every claim checked against the code |
| Tue Jan 12, 7 PM | We start publishing |
| Wed Jan 13, 7 PM | All of it is in, and opens signed out |

---

## Status Dashboard

### Phase 0: ground (Wed Dec 30 to Thu Dec 31)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| 0.1 | Repo, this plan, both task files, the detail docs | `PLAN.md`, `*_TASKS.md`, `docs/plan/` | Claude, **Stephen** checks | ✅ | n/a | Public, with a clean secret scan. Each task file matches this table row for row | Done Wed Dec 30, 11:08 PM EST: public, 81 commits scanned, no secret found. |
| 0.2 | Your laptop works: clone, Node 24, pnpm 10, Rust stable with `wasm32-unknown-unknown`, Docker | n/a | everyone | 🟡 | H1 | `make check` passes, and you wrote your name in Notes | Windows: use WSL. Started Thu Dec 31, 5:39 PM EST. |
| 0.3 | Read the contract and the database doc. Say what you'd change before code depends on them | `packages/contract/`, `docs/plan/DATABASE.md` | **Deem**, **Stephen** | 🟡 | 1 | "read, OK" or a question under Open Questions, from each of you | After that it's version 1. → Stephen: Deem has read it, five points under Q1, Thu Dec 31, 5:39 PM EST. |
| 1 | Contract in TypeScript and Rust with recorded events, CI with guards, preview deploys, rollback steps | `packages/contract/`, `.github/`, `Makefile`, `docs/rollback.md` | Claude, **Stephen** checks | 🟡 | n/a | CI is green. Each guard was seen to fail once. Preview A, preview B, back to A, then B again | The Amplify skill was installed before the first commit: `docs/proof/` |

### Phase 1: the short tests (Thu Dec 31 to Sat Jan 2)

Each one answers a question we'd otherwise guess. Results go in `docs/spikes/<id>.md`, good or bad.

| # | Question | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| 2a | Can we read the old screen and type from outside the emulator? | `spikes/2a/` | Claude | ✅ | n/a | Text right on three programs, 50 paced keys, 0 lost | Backup: xdotool. Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 1:16 AM EST: 19 of 19 named tests again in the new image, 50 paced keys and 0 lost on SCCV, Alankar and Camera3, docs/spikes/2a.md. |
| 2b | Does the machine work on AWS: wake, sleep, stop, age limit? | `spikes/2b/` | Claude, **Deem** reads it | ✅ | 1 | Wake under 3 s in 19 of 20, same screen, next key works | Backup: Fargate. Done Wed Dec 30, 11:08 PM EST: 20 of 20 wakes, slowest 0.75 s. docs/spikes/2b.md. |
| 2c | Kill it at 11 points. Is anything lost or doubled? | `spikes/2c/` | Claude, **Deem** reads it | ✅ | 2a, 2f | 0 lost, 0 doubled, 10 kills at each point | Started Wed Dec 30, 11:08 PM EST. Done Wed Dec 30, 11:48 PM EST: 110 kills at 11 points, 0 lost, 0 doubled, 3 broken rules were caught. Local, SCCV, add only. docs/spikes/2c.md. |
| 2d | Does our script work on a program it never saw? | `spikes/2d/` | Claude | ✅ | 2a | One record saved with start-up keys only | By Sun Jan 3. The first result is kept forever. Started Thu Dec 31, 1:17 AM EST. Done Thu Dec 31, 2:24 AM EST: failed blind (0 of 5), passed after general repairs (7 of 8, twice), docs/spikes/2d.md. |
| 2e | Do the access rules hold on the live Data API? | `spikes/2e/` | Claude with **Deem** | ✅ | 1 | Every table and function, for every role, refuses what it should. A guest works with sign-in off | Own schema, never `migrations/`. Started Wed Dec 30, 11:08 PM EST. Done Wed Dec 30, 11:32 PM EST: 310 of 310 answers right on the live Data API, one loosened rule was caught. docs/spikes/2e.md. |
| 2f | Do the save rules hold in every order of events? | `spec/` | Claude, **Deem** reads it | ✅ | n/a | Designs A, B and C fail with a trace. E passes | TLA+. Done Wed Dec 30, 11:08 PM EST: A, B, C and D fail with a trace, E passes. docs/spikes/2f.md. |
| 2g | Does one checker give the same answer in both places? | `spikes/2g/`, `crates/` | Claude | ✅ | 3 | Same answer native and as WebAssembly on every saved file | Needed before the first live save. Started Wed Dec 30, 11:14 PM EST. Done Wed Dec 30, 11:36 PM EST: 572 calls and 44 real old files, same answer native, in Node, Chromium, Firefox and WebKit. docs/spikes/2g.md. |
| 2h | Can we catch what the old program prints? | `spikes/2h/` | Claude | ✅ | 2a | One real bill's text in a file, from a normal print | If not, the printed bill is cut. Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 1:16 AM EST: a print after a save on all four programs, two through our 365-byte helper, docs/spikes/2h.md. |

### Phase 2: the core loop (Thu Dec 31 to Wed Jan 6)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| 3 | Screen reader and file reader | `crates/text/`, `crates/screen/`, `crates/book/`, `crates/dbf/`, `crates/fixed/` | Claude | ✅ | 1 | One row added and the old rows are the same, on real files | The runner, the browser and the checker use this same code. Done Wed Dec 30, 11:08 PM EST: 40 of 42 real files read, 9,833 random edits all reported. |
| 4 | The old programs: rights, clean sample books, maps | `programs/` | Claude, **Stephen** checks the rights | 🟡 | 3 for the maps | No original person's name is left in any byte. Each program has its licence and source | Started Wed Dec 30, 11:08 PM EST. |
| 5 | **Tables, access rules, the line, the save rules** | `migrations/`, `tests/sql/`, `docs/design/` | **Deem** | 🟡 | 2e, 2f to finish | Every test named in Task 5 passes | Start on day one with the six small tables in `docs/design/`. Started Thu Dec 31, 5:39 PM EST. |
| 6 | **The driver** | `crates/driver/` | **Deem** | 🟡 | 1 to start, 3 and 4 to finish | Wrong box stops before typing. A mismatch never saves | Starts on recorded screens. Started Thu Dec 31, 5:39 PM EST. Jan 1: the 12 faults of the review are fixed, each with a test, in PR 27. It types customers into the real S.C.C.V. on a laptop. Alankar, Camera3, Fluxo and dhpos have only been tried on drawn screens, so it must not type into a real book of those before a live run of each. |
| 7a | **The machine: start, load, save, recover** | `crates/runner/`, `machine/` | **Deem** | 🟡 | 2a, 2b, 5, 6 | One customer goes in live. A second process downloads the file and finds the row | Passes together with 8a. Started Thu Dec 31, 6:48 PM EST. Jan 1, on a laptop, nothing on AWS yet: a guest's entry goes through the real tables, the Gatekeeper, the real S.C.C.V. and the checker, and ends Saved with the row in the file. An open page sees the old screen meanwhile. Six tests, also against Amplify's own local stack. They need `lane/rules`. |
| 7b | **The machine: keyboard restart and the 7 hour change-over** | `crates/runner/` | **Deem** | ⬜ | 11a | A swap at the age limit loses nothing |  |
| 8a | **Checker, Gatekeeper, wake, cut, hourly sweep** | `functions/` | **Deem** | 🟡 | 1, 2b | A stored book with the wrong customer is refused. Two callers get one machine | Starts from two saved files. Started Thu Dec 31, 6:14 PM EST. Jan 1: `/door`, `/wake`, `/copy`, the checker and the sweep run on a laptop, also against Amplify's own local stack. Open: `/cut`, and everything on AWS. |
| 8b | **Limits, cleaning, full house** | `functions/gatekeeper/`, `functions/cleaner/` | **Deem** | ⬜ | 7a, 8a | Ten visitors on one network. Guest data is gone within 24 hours |  |
| 9 | The phone form, every state | `apps/web/src/phone/` | **Stephen** | 🟡 | 1 | Every state from recorded events. Saved is in view at 390 x 844 without scrolling | Started Wed Dec 30, 11:08 PM EST. |
| 10 | The desk page, flat and finished | `apps/web/src/desk/` | **Stephen** | ✅ | 1 | Six widths with no sideways scroll. Works with scripts off for the first line | Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 5:15 AM EST: layout.spec.ts: no sideways scroll at 6 widths. access.spec.ts: one line without scripts. |
| 11a | First whole save, then edits, clash, keyboard hand-over, restore path | `apps/web/src/main.tsx`, `apps/web/src/session.ts`, `tests/e2e/`, and **Deem's** half in `migrations/`, `crates/runner/` | **Stephen** and **Deem** | ⬜ | 7a, 8a, 9, 10 | A guest saves on the live address. A second browser finds the row within 2 s of Saved |  |
| 11b | Roles, ten phones, shared drafts | same | **Stephen** and **Deem** | ⬜ | 7b, 8b | 50 jobs from 10 phones make 50 rows. Ten repeated taps add none |  |
| 12 | Weak signal, and the practice copy in the browser | `apps/web/src/phone/outbox.ts`, `apps/web/src/local/`, `crates/web/` | **Stephen** | 🟡 | 1 for the line, 6 for the practice copy | Cut the network after the tap, reload, reconnect: one row | Started Wed Dec 30, 11:08 PM EST. |

### Phase 3: proof (Tue Jan 5 to Sun Jan 10)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| 13 | **Pull the plug** | `bench/plug/`, `apps/web/src/desk/power.ts` | **Deem**, the button is **Stephen's** | ⬜ | 11a | 110 confirmed cuts: 0 lost, 0 doubled, 0 surprise rows |  |
| 14 | Learn a program | `crates/finder/`, `apps/web/src/desk/learn/` | Claude | ⛔ | 6, 7a | At least one form in each program, and 5 of 5 records it never saw | Started Thu Dec 31, 2:59 AM EST. Taken out of the product Sat Jan 2, 5:47 AM EST: the helper drafted maps but did not pass its review, because it could count a record as found that was not stored as typed. A person makes the map in `/setup`. The work is on `lane/learn2`. |
| 15 | Person against machine | `bench/twin/` | Claude, **Stephen** types | ⬜ | 11a | 20 of 20 records the same. `make prove` prints the table from a clean clone |  |
| 16 | Owner setup, upload, take your shop with you | `apps/web/src/setup/`, `apps/web/src/desk/files/`, **Deem's** half in `migrations/`, `functions/` | **Stephen** screens, **Deem** server | ⬜ | 5 to start, 11b and 14 to finish | A person who didn't build it opens the zip on a clean computer and finds the record |  |
| 17 | **Edits, conflict, history, undo** | `crates/runner/src/replay.rs`, `migrations/`, screens in `apps/web/src/desk/history/` | **Deem**, screens **Stephen** | ⬜ | 11a | Five adds, undo the 2nd, four remain and nothing else differs |  |
| 18 | Extras, in the order in `TASKS.md` | `apps/web/src/extras/`, **Deem's** half in `functions/` | **Stephen** screens, **Deem** server | ⬜ | what each one uses | Each has one browser test |  |
| 19 | `/proof` and the reviewer's page | `apps/web/src/proof/`, `docs/JUDGE.md` | **Stephen** | 🟡 | 1 to start | Every number has a file behind it and shows with scripts off | "not run yet" until a result exists. Started Thu Dec 31, 1:17 AM EST. |

### Phase 4: worldwide (Thu Dec 31 to Sun Jan 10)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| W1 | Letter tables that are proven | `crates/text/` | Claude | ✅ | 1 | A wrong table is not saved. "Descrição" shows right on the old screen | Core. By Sun Jan 3. Done Wed Dec 30, 11:08 PM EST: 24 tables, each checked against two outside lists. |
| W2 | Find a program's letter table | `crates/finder/src/table.rs` | Claude | 🟡 | W1, 14 | Two programs from Brazil, two different tables, both found | Started Thu Dec 31, 2:45 AM EST. |
| W3 | The phone in 20 languages, every US state and time zone | `apps/web/src/words/` | **Stephen** | 🟡 | 1, 9 | CI fails on a word outside the list. Three languages fill one 1994 book | Started Wed Dec 30, 11:19 PM EST. |
| W4 | Right to left | `crates/text/src/order.rs`, phone layout | **Stephen**, Claude the Rust half | 🟡 | W1, W3 | The phone turns around. The old screen never does | Started Wed Dec 30, 11:19 PM EST. |
| W5 | Real old programs from other countries | `programs/` | Claude | 🟡 | W1, 6 | 5 of 5 records per language: typed, seen, stored, reopened | Thu Dec 31, 4:27 AM EST: Portuguese, German and Dutch 5 of 5 each, also by the real checker. Persian not run, licence not clear. Kiosk and Marjan are not in the repo: docs/spikes/w5.md |
| W6 | **Machines near the shop** | `functions/template.yaml`, `docs/regions.md` | **Deem** | ⬜ | 8b | One real checked save in each region we name |  |
| W7 | Japanese, one test | `docs/spikes/cjk.md` | Claude | ✅ | Gate B | One line read, one word typed. If not, the page says so | Started Thu Dec 31, 5:37 PM EST. Done Thu Dec 31, 5:37 PM EST: One line read and one word typed in a Japanese text editor of 1993, 4 of 4 starts, docs/spikes/cjk.md. No shop program tried, not supported in the product. |

### Phase 5: the look (Thu Dec 31 to Sun Jan 10)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| U0 | Two drafts of the room and the phone form. Stephen picks | `art/drafts/` | **Stephen** | ✅ | n/a | One of each is picked | Started Wed Dec 30, 11:08 PM EST. Done Wed Dec 30, 11:27 PM EST: Stephen picked draft A on Dec 30, from pictures of both side by side. |
| U1 | Colours, type, icons | `apps/web/src/look/` | **Stephen** | ✅ | n/a | Contrast is computed for every pair | Done Wed Dec 30, 11:08 PM EST: 8 themes with the lamp on and off, every pair computed. |
| U2 | The live old screen, sharp at every size | `apps/web/src/look/crt/` | **Stephen** | ✅ | 1, U1 | Our pixels equal the font's own at ratio 1, 1.5, 2 and 3 | Done Wed Dec 30, 11:08 PM EST: 0 wrong pixels at ratio 1, 1.5, 2 and 3. |
| U3 | The office desktop: windows, themes, menu | `apps/web/src/look/desktop/` | **Stephen** | ✅ | 10, U1 | Every window works by keyboard | Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 5:50 AM EST: windows.spec.ts opens every window by menu, by icon and on a phone, with the keyboard only. |
| U4 | The 3D room | `art/`, `apps/web/src/look/room/` | **Stephen** | ✅ | U0 | Under 80,000 triangles and 1.2 MB. 0 frames drawn when nothing moves | Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 5:15 AM EST: graphics.spec.ts: under 80,000 triangles in every frame, parts under 1.2 MB, 0 frames in 10 s at rest. |
| U5 | Desk objects that each do a real job | `apps/web/src/look/room/` | **Stephen** | 🟡 | U4, 13 | The power strip cuts the real machine | Started Thu Dec 31, 3:54 AM EST. |
| U6 | Sound, all made in code | `apps/web/src/look/sound/` | **Stephen** | ✅ | U1 | Silent before the first tap. One click per real letter | Started Wed Dec 30, 11:08 PM EST. Done Thu Dec 31, 5:15 AM EST: sound.test.ts: silent before the first tap, one sound per letter, mute at once. |
| U7 | Sleep, wake, screen saver, small screens | `apps/web/src/look/` | **Stephen** | 🟡 | U3, U4 | All 12 checks in `docs/look/BRIEF.md` part B13 | Started Thu Dec 31, 3:54 AM EST. |

### Phase 6: phone apps (Thu Dec 31 to Mon Jan 11)

They never take time from 7a, 11a or 13.

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| M1 | Six one-hour phone tests | `spikes/mobile/` | **Stephen** | ⬜ | H7 | The pass marks in `docs/plan/MOBILE.md` |  |
| M2 | The camera reader and the shared Rust core | `crates/eye/`, `crates/mobile/` | Claude | 🟡 | 3, 6 | All 2,000 letters right on saved photos. Glare gives "not sure", never a guess. **Not met:** with faint dots it reads a wrong letter and is certain (`docs/spikes/eye.md`), so the camera reader is out of the product | Started Wed Dec 30, 11:19 PM EST. The shared core builds for both phones and passes on a simulator and an emulator, with drawn pictures. No camera photo yet. See `docs/spikes/mobile-core.md`. |
| M3 | iPhone app | `apps/ios/` | **Stephen** | 🟡 | 1, H7, H8 | Sign in, fill, scan, send later, lock screen | Started Wed Dec 30, 11:58 PM EST. |
| M4 | Android app | `apps/android/` | **Stephen** | 🟡 | 1, H8 | The same, as a signed file on GitHub Releases | Started Wed Dec 30, 11:58 PM EST. |
| M5 | Type on a real old computer, and the keyboard bridge | `bridge/`, both apps | **Stephen** | ⬜ | M1, M2, H9 | 20 of 20 records right. Says "Read back on the screen", never Saved | Taken out. The last check still found a wrong letter read as certain. See `docs/plan/MOBILE.md` |
| M6 | **Lock-screen sender** | `functions/notifier/` | **Deem** | ⬜ | 1 to start, 5 and H8 to finish | One message per change of state. An old message is ignored |  |

### Phase 7: finish (Mon Jan 11 to Wed Jan 13)

| # | Task | File(s) | Owner | Status | Deps | Accept | Notes |
|---|---|---|---|---|---|---|---|
| 22 | Polish by eye | `apps/web/` | **Stephen** | ⬜ | U7 | Stephen says yes to each of the 8 main states |  |
| 23 | One fixed release, outside review, security scan | `docs/release/` | Claude, everyone reads | ⬜ | all | No open serious fault on the visitor's path. A stranger can run the README |  |
| 24 | The film | `film/` | **Stephen** | ⬜ | 23 | Opens signed out |  |
| 25 | README, article, project page | `README.md`, `docs/claims.md` | **Stephen**, **Deem** reads the backend half | ⬜ | 23 | Every claim has its file |  |
| 26 | Stay alive: a real save every day, two alarms | `.github/workflows/alive.yml` | Claude, **Deem** gets the second alarm | 🟡 | first deploy | A wrong address makes both alarms ring | Through Sat Feb 13. Started Thu Dec 31, 4:47 AM EST. |

---

## Steps only a person can do

| # | What | Who | By | Status |
|---|---|---|---|---|
| H1 | Accept the GitHub invite to this repo | **Deem** | Thu Dec 31 | ✅ |
| H2 | Start the project on Builder Center and invite Deem there, once the product is built. Only the project lead can edit it | **Stephen** | Mon Jan 11 | ⬜ |
| H3 | Accept that Builder Center invite. Your profile has to match your real age, country and job | **Deem** | Mon Jan 11 | ⬜ |
| H4 | Deem builds and tests in an AWS account of their own, with two-step sign-in. The code comes through this repo, and the public site is deployed from the project account | **Deem** | when 7a starts | ⬜ |
| H5 | Two-step sign-in on GitHub and AWS, both of us | everyone | Thu Dec 31 | ⬜ |
| H6 | Pick one draft of the room and one of the phone form (U0) | **Stephen** | Thu Dec 31 | ✅ |
| H7 | An iPhone, and a Pixel or Samsung, on the desk for tests. The Pixel 10 and an iPhone 17 Pro are here | **Stephen** | Thu Dec 31 | ✅ |
| H8 | Apple push key, Google ID check, Firebase project. Done Jan 1: the Firebase project with the Android app in it, and Google asks for no further ID check. The Apple app id with pushes and a push key that works for this app alone, for apps installed from a developer's Mac (an app from TestFlight or the store needs a second key). The Android signing key. Keys are in Stephen's Keychain only. The app record in the Play Console is a draft, nothing is published | **Stephen** | Sat Jan 2 | ✅ |
| H9 | Not needed any more: the keyboard bridge is out of the product | n/a | n/a | n/a |
| H10 | Read the phone's words in Portuguese, Spanish and German on a real phone, 20 minutes each | people Stephen finds | Fri Jan 8 | ⬜ |
| H11 | Make the repo public | **Stephen** | Wed Dec 30 | ✅ |
| H12 | Publish the project | **Stephen** | Tue Jan 12, 7 PM | ⬜ |

---

## Lanes and file ownership

One owner for each folder. If your row needs a change in someone else's folder, open a pull request and they review it, or write it under Open Questions.

| Path | Owner | Notes |
|---|---|---|
| `migrations/`, `tests/sql/`, `docs/design/` | **Deem** | Nobody else writes a migration |
| `crates/driver/`, `crates/runner/`, `machine/` | **Deem** | |
| `functions/`, `docs/regions.md` | **Deem** | |
| `bench/plug/` | **Deem** | |
| `packages/contract/`, `.github/`, `Makefile`, root manifests and lockfiles | Claude | A change to the contract needs a yes from both of you |
| `programs/`, `crates/screen/`, `crates/text/`, `crates/book/`, `crates/dbf/`, `crates/fixed/`, `tests/books/` | Claude | |
| `spec/`, `spikes/` | Claude | Deem reads every result before he builds on it |
| `apps/web/src/phone/`, `apps/web/src/words/`, `apps/web/src/local/`, `crates/web/` | **Stephen** | |
| `apps/web/src/desk/`, `apps/web/src/look/`, `apps/web/src/setup/`, `art/` | **Stephen** | except `desk/learn/` |
| `crates/finder/`, `apps/web/src/desk/learn/`, `apps/web/src/proof/`, `bench/twin/`, `docs/results/` | Claude | |
| `crates/eye/`, `crates/mobile/`, `apps/ios/`, `apps/android/`, `bridge/` | **Stephen** | |
| `tests/e2e/`, `apps/web/src/extras/`, `README.md`, `docs/claims.md`, `film/` | **Stephen** | |
| `PLAN.md` | both of us, your own rows | |
| `*_TASKS.md` | Claude keeps them equal to this file | |

**Reviews:** same day. Anything that touches access, saving, secrets or deploys gets a second reader before it goes in.

## Open pull requests (read before touching these files)

None yet.

---

## Shared Contracts

| # | Contract | Owner | Who uses it | Where |
|---|---|---|---|---|
| C1 | Jobs, states and receipts | Claude writes, both approve | database, driver, runner, phone, apps | `packages/contract/src/index.ts` |
| C2 | Live events and client messages (the socket) | Claude writes, both approve | runner, phone, desk, apps | `packages/contract/src/index.ts` |
| C3 | Door, cut and wake (the Gatekeeper) | Claude writes, both approve | Gatekeeper, phone, desk | `packages/contract/src/index.ts`, `docs/plan/CONTRACT.md` |
| C4 | Forms, boxes, letter tables | Claude writes, both approve | driver, checker, phone, finder | `packages/contract/src/index.ts` |
| C5 | Database functions | **Deem** | phone, Gatekeeper, runner, checker | `docs/plan/DATABASE.md`, then `migrations/` |
| C6 | Recorded events: one example of every message | Claude | every test | `packages/contract/recorded/` |

**A change to a contract is announced in the chat before the commit,** and the commit starts with `CONTRACT:`.

---

## Decisions

| # | Decision | Date |
|---|---|---|
| D1 | Stephen has frontend and mobile, Deem has backend | Dec 30 |
| D2 | Main old program: a Portuguese car dealership system from May 1994 (GPL-3.0) | Dec 30 |
| D3 | One copy is the book. The shop moves to the live copy, and the old PC opens that same copy | Dec 30 |
| D4 | The database alone decides what is saved. The files in S3 never do | Dec 30 |
| D5 | The machine gets no AWS power over the database, only a one-shop secret and a short list of functions | Dec 30 |
| D6 | Rust for the reader, driver and checker, so the same code runs on AWS, in the browser and on phones | Dec 30 |
| D7 | Our code is MIT. Each old program and emulator keeps its own licence, in its own folder | Dec 30 |
| D8 | The look: a 1990s back office around the old program, and one plain, new phone | Dec 30 |
| D9 | Plain Vite, no server rendering. Automatic promotion stays on. Only the `release` branch reaches the live address | Dec 30 |

## Open Questions

- [x] **Q1:** Deem, what would you change in `packages/contract/` or `docs/plan/DATABASE.md`? Needs **Deem**, before he writes the first migration
  - **Deem, Dec 31:** read, OK, with these points. All five are answered below each one:
  - **Q1a, blocks the first save (7a):** the phone sends no customer number (`code`), as settled in point 44. `crates/check/src/typed.rs` refuses an add when a box of the map is missing, and `programs/sccv/map.json` has `code` as a box. Can the checker let the box of the key column be missing, and take the number from the new row?
    - **Stephen, Dec 31: yes.** Only the box of the key column may be missing, and only on an add. Every other missing box is refused as today. In work on our side, in `crates/check`. You can build on it.
  - **Q1b, CONTRACT:** `RecordRow.rev` is 1 or more, but the 22 starting records belong to revision 0. Can it be 0 or more?
    - **Stephen, Dec 31: yes.** 0 or more. `rowVersion` stays 1 or more. In work on our side, in both languages.
  - **Q1c:** point 51 says the runner has no way out to the internet, but it has to call the Data API. Proposal: only the runner's own user may go out. The emulator runs as another user with no network. The test `emulator_cannot_reach_internet_or_secret` stays.
    - **Stephen, Dec 31: yes.** Only the runner's own user, and only to the addresses it needs. Point 51 gets the new words.
  - **Q1d:** `take_keyboard`, `restore_copy`, `preview_undo`, `pause_line` and `resume_line` do not say which shop. They get an optional `shop_id`, so today's calls keep working. A person in two shops has to send it.
    - **Stephen, Dec 31: yes.** Optional `shop_id` in all five.
  - **Q1e, for row 17:** `crates/check` answers "unsupported job" to an undo. It needs the undo check by Thu Jan 7.
    - **Stephen, Dec 31: yes.** We build the undo check by Thu Jan 7.
- [x] **Q4, for the first save (8a):** answered below, Dec 31
  - **Deem, Dec 31:** `check` answers `rowChanges` by the columns of the file, in raw form. The database keeps records by the fields of the form, as a person reads them (`seen_hash` is made from those). The rule for that is `check::display`, in your crate, and I do not want a second one in TypeScript. Can `Answer` also carry `records: {added, changed, deleted}`, each entry `{formId, key, values, other}`? `values` has every box of the form by its key, through `display`. `other` names the changed columns that no box stands for, and on an add the ones that are not empty. A row of a table without a form has `file` and no `formId`
  - The same for a whole book, for revision 0: `records(meta, bytes)` in `crates/web` gives `[{formId, key, values}]`. `private.put_program` takes that list for the 22 starting records
  - **Stephen, Dec 31: yes to both.** In work on our side, in `crates/check` and `crates/web`. The aim is to have it on main by Sat Jan 2. It is only added, `rowChanges` stays as it is. The shape you can build on:
    - `records: {added, changed, deleted}` in every accepted answer. Each entry is `{formId, key, values, other}` as you wrote it, and `{file, key, values, other}` for a table without a form, where `values` is empty and `other` names the columns. `key` is the same text as in `rowChanges`. `values` is the record after the change, and for `deleted` the record as it was
    - One addition: a value that the rule of its box cannot show, like a birthday in another century, is never guessed. Its key is left out of `values` and stands in `unread: [key]`. The list is only there when it is not empty. An add or an edit from the phone never has it, because the check refuses those
    - Hidden fields are in `values` too, because only the server gets this answer. Take them out before the `hash` and put them in `record_private` (point 4)
    - `records(meta, bytes)` in `crates/web`: `meta` is as for `read_book`, plus `map`. It gives `[{formId, key, values}]` for every live record of the form's file, in the order of the file, with `unread` as above
- [x] **Q5, for row 17:** the first `preview_undo` answers `null`, because a machine has to make the preview first. Answered below, Dec 31
  - **Deem, Dec 31:** the web, the iPhone and the Android app read a `null` there as an error (`apps/web/src/phone/backend.ts`, `previewUndo`). Can all three ring `/wake` without a job number after a `null`, and ask again every 2 seconds until the preview is there? The bell counts an asked preview as work, so it starts a machine that is asleep. A preview that cannot be made answers 409 `cannot_rebuild`
  - **Stephen, Dec 31: yes, all three.** In work on our side: the web, the iPhone and the Android app. Nothing changes for you, it follows what `lane/checker` does now. The rule is in `docs/plan/CONTRACT.md`, under the table of who may do what
    - After a `null` the phone rings `/wake` without a job number, asks again every 2 seconds, and rings again every 10 seconds, in case the bell was not heard or the machine stopped
    - While it waits, the person reads "This takes a moment." and can say no. After 2 minutes it stops and says that nothing was changed. A new tap goes on with the same preview, because yours counts for 10 minutes
    - We read the word in `details` of the 409, so please keep those words. `book_moved` is asked again with the new head, `cannot_rebuild` and `changed_later` say that this entry cannot be undone
    - Found on the way: our three pages also offered Undo on an edit, which `why_no_undo` rightly refuses. We take that button away
- [ ] **Q6, for rows 5, 7a, 8a and 17:** Deem, `docs/plan/SQL_DIFFERENCES.md` lists 32 places where your SQL at 43dbd53 and `CONTRACT.md` or `DATABASE.md` say different things, the most harmful first. A `T` marks what touches the tables, so it is cheaper before the first deploy
  - The last table there has five places where the new text asks more than our answers of Dec 31. Say no where it does not fit, and we talk about it
  - It also has a proposal which tests have to be green for which step. Your tasks and dates are not changed
  - **Deem, Jan 1:** most of it is right and built, in four new migrations on `lane/tables`. The numbers are those of your list, and 31 and 32 stand there twice
    - **Done in the tables:** 1 without the message to a running machine, 2, 3, 4, 7, 8, 9, 10, 11, 12, 13, 15, 18, 19, 20, 21, 22, 25, 26 and 28. 17 has its columns, but a preview does not use them yet. 23 stays as it is. 32 was there: a device name has at most 40 letters
    - **With row 17:** 5, 6, 14, 24, 29 and the words of 31. **With the desk (11a):** 16 and 27. **With the cleaner:** 30
    - **From the real runs:** 31, the fill signs of the cash register, is in work on `lane/driver`. 32 needs nothing from us. 34 is kept with every check
    - **Yes** to the four gates, and to a desk visit that ends `unsure` when only the runner restarts. The joining was never built
    - **33, the folder `FORKED`:** I propose that the map names the folders that a program may make, and that the machine carries those and refuses every other one. Until then a shop with one sale in the cash register is refused. OK?
      - **Stephen, Jan 1: yes.** The map names each folder a program may make, and the machine carries those and refuses every other one. It stays as you built it until the map has the list. The list in the map is our side: for the cash register it is `FORKED`, for the other programs it is empty
      - **Our side, Jan 1: the list stands in the program's manifest as `bookFolders`, and not in the map of a form.** One program can have several forms, and the machine reads the manifest already. For the cash register it is `["FORKED"]`, for the other four `[]`. Each name is in capitals and one level deep
        - **→ Deem:** the contract has the new required field `bookFolders`. The checker wants the file as `FORKED/AKLJHN.FGH`, with a "/", and no entry for the folder itself
    - **Checked on Jan 1, on Amplify's own stack on a laptop: `sid` is in the token, but SQL never gets it.** So `take_keyboard` refused everybody who signed in. Our key instead (`lane/checker`, 27ce4928): the page makes one random number (`crypto.randomUUID()`), keeps it in its own storage and sends it as the header `x-sign-in` with each database call and to the Gatekeeper. Same number, same session. Without it a signed-in person can do everything but take the keyboard. It only tells the phones of one person apart and gives no right. **→ Stephen:** `backend.ts` needs this header once a shop can sign in. Guests need nothing
    - **For `lane/rules`:** a guest add goes the whole way to `saved` with `lane/checker` and your branch merged together, with the real tables and the real checker, on a Mac. On `main` alone the apps refuse `shopId` and `rightsVersion`, so your branch has to be on `main` before the first live save
      - **On `main` since Jan 1, 5a36cd1f:** the contract of `lane/rules`, the web page and both phone apps on it. `lane/rules` holds nothing more than `main`. Reviews of PR 1 and PR 26 stand as comments there, with four tests on `review/tables`. Two jobs for CI are ready: PR 28 runs your SQL tests and goes in right after PR 1. `lane/real-ci` runs both `test:real` and goes in right after PR 26
- [x] **Q2:** Which hours can each of you not work before Jan 13? Both answered, Dec 31
  - **Deem:** off the evening of Dec 31 and on Jan 1, busy on weekdays in the day, free otherwise
  - **Stephen:** no hours blocked. Works on it every day, also after our side is done, so ask any time
- [x] **Q3:** Whose phone rings for the second alarm (row 26)? **Deem's.** Yes from Deem, Dec 31

---

## Coordination Protocol

1. **Before starting a task:** `git pull`, set your row to 🟡 with the time in Notes, commit only `PLAN.md`, push. That push is your lock. `./scripts/plan claim 5` does it for you.
2. **After finishing:** set it to ✅ with one line on how you know it works. Commit, push.
3. **If blocked:** set it to ⛔ with a one-line reason, and ping whoever can help.
4. **Hotfixes** skip this. Fix it, then update the row right after.
5. **Commit messages.** Status: `status: 5 🟡 tables started`. Code: `feat: ...`, `fix: ...`, `test: ...`, `docs: ...`. Contract: `CONTRACT: <field>, <reason>`.
6. **Handoffs:** write `→ Name` in Notes.
7. **Pull requests:** one open batch per lane, merged with a merge commit. Never squash, rebase or force-push.
8. **The daily note.** Each morning, one line each in the chat: done, next, stuck.

If both of you claim the same row, the second push is refused. Pull, see the claim, pick another row. Editing on github.com works too.

```bash
git pull
./scripts/plan claim 5      # sets the row to 🟡 with the time, commits only PLAN.md
git push
```

How to build and test: [`AGENTS.md`](AGENTS.md).

## Not doing

A chatbot. A dashboard. Typing whole sentences to an AI. Rebuilding an old program. App Store and Play Store releases. A browser extension. A second product. Typing into a real old computer (M5).

## Definition of Done

- [ ] A stranger opens the page, saves a record with no login, and a second phone finds it
- [ ] Pulling the plug at any of the 11 moments loses nothing and doubles nothing
- [ ] Every claim on the page, in the README and in the film has a file behind it
- [ ] All tests are green on the published commit and on the live address
- [ ] The app, the repo, the film and the article open signed out, on a phone
- [ ] Two alarms watch the live address through Sat Feb 13
