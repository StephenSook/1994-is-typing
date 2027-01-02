# The practice copy: the real old program in the visitor's browser

**Yes, it works.** js-dos 8.5.4 runs SCCV in Chromium, Firefox and Safari's engine. The page reads the 80 x 25 letters, their colours and the cursor from the emulator's memory. It never looks at a picture.

A person fills in the phone form. SCCV types it in by itself. The browser then shows "Saved in this browser". On this Mac that takes 3 seconds at reading speed.

```mermaid
flowchart LR
  A[Form] --> B[Entry kept in the browser]
  B --> C[Old computer 1 types and reads each box back]
  C --> D[Program closes its files. Take them out]
  D --> E[Old computer 2 opens the record again]
  E --> F[Shared checker compares both books]
  F --> G[(Book and receipt, one transaction)]
  G --> H["Saved in this browser"]
```

## Step 1, the proof

Three ways were on the list. The first one worked, so the DOS helper program and the changed emulator were not needed and not tried.

| Question | Answer | How it was checked |
|---|---|---|
| Letters, colours, cursor from memory? | Yes | `_dumpMemory` of js-dos gives the first megabyte as the old computer sees it. We search for the real place of that memory once and find exactly one. Direct reading and the js-dos copy differ in 0 bytes, over the screen and the first 640 KB |
| Keys at our pace, letter table 860? | Yes | Each key goes into the old computer's own key buffer as a cp860 byte. The driver waits until the cursor moves |
| Files out, frozen at the right moment? | Yes | After "Deseja continuar? N" SCCV closes its files. One second later they are still the same. Only `CVBCLIEN.DBF` and `CVICLI1.NTX` changed |
| A book back in? | Yes | A new computer got the changed book, found the customer and showed every box |

Run it: `python3 spikes/js-dos/prove.py <js-dos folder> <SCCV book> [chromium|firefox|webkit]`.

Three things we learned:

- The published js-dos never sets a name that its own memory copy needs (`HEAPU16`). We set it. Without that the call fails.
- When SCCV is left with Alt+X it packs and sorts its files again. So the freeze moment is the menu, not the end of the program.
- In Safari's engine no timer runs while js-dos sends itself messages. Our code waits on those messages too. Without that it never reached the first menu.

## What the page calls

```ts
const practice = await openPractice({ onEvent: (e) => setPage((p) => receive(p, e, Date.now())) });
const { id, problem } = await practice.save(values);
says(page, id, { mode: 'practice', storedJobId: practice.stored().has(id) ? id : undefined });
```

- `apps/web/src/local/index.ts` is all that belongs in the first bundle. `PracticeOffer` is the card with the button "Start practice, 1 MB". Nothing is fetched before that tap.
- The events are the contract's own: `snapshot`, `screen`, `keyboard`, `job`, `box`, `bytes`, `record`. In the contract the place is called `practice`, not `browser`.
- `forPractice` and `checkBox` in `sccv.ts` fit the form of the program to the practice copy.
- `practice.clear()` empties the browser. The page needs a clear button for it.
- After the start it needs no network at all.

`set_aside` comes with a reason. `storage_full` means that the browser had no room. The general words "It failed twice" are wrong for that one, so the page needs its own line.

## Rules it keeps

- An entry goes into the browser's database first. A fault of our own, with nothing strange in the old computer's files, gets one more try. After two tries the entry is set aside. What the copy did not type itself is [asked about](#when-the-old-computer-holds-something-that-we-did-not-type).
- Every box must show the approved value before the next one is typed. The fixed words of the form have a hash.
- The checker is `crates/web`, the code that the cloud will use too. Before it runs we also refuse a changed program file, a new or missing file, and any changed file that is not on the list.
- The kept book has a hash. If one byte differs at the next start, nothing is typed into it.
- One tab at a time. In a browser that cannot hold a second tab back (one without `navigator.locks`) the copy does not start, and the page says so.

## Tests in real browsers

`apps/web/test/local/browser.mjs`, with the real program, under a strict content policy (no `eval`, no scripts from a `blob:` address). Chromium 161, Firefox 162 and WebKit 27.2.

| Test | What it does |
|---|---|
| `amplify_down_practice_works` | Blocks everything but the page's own files, then goes from the tap to "Saved in this browser" |
| `reload_keeps_it` | Same bytes after a reload, then two more entries in a line |
| `storage_full_is_not_saved` | Room for the entry, not for the book. Chromium only |
| `no_room_at_all_says_so` | Not even the first write fits. Chromium only |
| `cut_during_save` | Closes the tab at 16 moments, on both sides of the write. Book and receipt are always both there or both absent, and the customer is there once. When nothing was written, nothing is typed before a tap |
| `practice_never_sends` | Counts every request after the start: none |
| `wrong_book_is_refused` | A wrong byte in the new row and in an old row: never saved, and a person is asked. A wrong byte in the kept book: nothing starts |
| `every_letter_goes_through` | All 69 letters and signs the form allows, in capitals |
| `second_tab_is_refused` | The second tab is told why |

I broke the code in seven ways to see the tests fail: no hash check, no checker, a storage error ignored, book and receipt in two steps, no write at all, a request with the entry in it, and loading before the tap. All seven went red. The one without the checker passed at first, so I made that test stricter.

One more, `failing_start_is_said`: js-dos gets no memory. The page says that the copy did not start, and the next tap starts it. After the plug an entry waits for a good start and goes on. Before, the page waited three minutes without a word. These tests need browsers, so `pnpm test` does not run them. CI runs them in all three browsers.

## Numbers

Download: **981,618 bytes** with gzip. That is the emulator (501,023 and 30,681), the checker (276,676), SCCV with its book (159,716) and our code (about 13,500). The three big files are packed by us, so the size is the same on a host that does not pack WebAssembly.

Middle of 3 starts and 9 saves, on an Apple M5 Pro, files from the same Mac:

| Browser | Start | Save, 25 ms between letters | Save, as fast as it goes |
|---|---:|---:|---:|
| Chromium | 67 ms | 2,953 ms | 779 ms |
| Firefox | 97 ms | 3,004 ms | 782 ms |
| WebKit | 102 ms | 2,994 ms | 774 ms |
| Chromium, held still 4 parts of 5 | about 475 ms | 4,866 ms | 3,360 ms |

The last row is not exactly "4 times slower". The browser's own slowing does not reach a worker: a test sum in the worker took the same time with it. So the whole process was stopped and let go again many times a second. The same sum was then 5 to 7 times slower. With a gentler setting it was 3 times slower, and a save took 4,993 ms. The start time leaves out the download. No real phone was measured.

## What it cannot do

- Only a new customer. No change, undo or restore.
- `AL` as a state is refused, because SCCV has a typing mistake in its own list. "S" for the buying group is refused, because it opens a second form.
- Birthdays from 1900 to 1999 only. The old box has two digits for the year.
- A postcode loses its zeros in front, because the old file keeps it as a number. The form shows this before Save.
- The path "the old program said no" is written but was never seen with the real program, because our own form check stops such values first.
- Safari may delete the data of a site that nobody visits for a week. We did not test that.

## Licences

SCCV is GPL-3.0 and js-dos is GPL-2.0. Both are separate, unchanged files with their licence and a link to their exact source on the offer card. Our own code talks to them by messages and memory. Whether that is enough for the MIT licence of this repo is the owner's decision. This is not legal advice.

`python3 spikes/js-dos/build.py check` fails when a shipped file differs from the published one, or when the checker's Rust source has changed since the build.

## A second home on GitHub Pages: a proposal, not turned on

Amplify can stop the whole site at its request limit. Then a plain page elsewhere still works. Its build is the test page of this spike:

```sh
PRACTICE_SITE="$PWD/dist/practice" pnpm --filter web exec vite build -c test/local/vite.config.ts
```

It uses relative addresses, so it also works below `/1994-is-typing/`. For the workflow, save this as `.github/workflows/practice-pages.yml`:

```yaml
name: practice-pages
on:
  workflow_dispatch:
permissions:
  contents: read
concurrency:
  group: practice-pages
jobs:
  build:
    runs-on: ubuntu-24.04
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - uses: pnpm/action-setup@v6
      - uses: actions/setup-node@v7
        with: { node-version: 24, cache: pnpm }
      - run: pnpm install --frozen-lockfile
      - run: python3 spikes/js-dos/build.py check
      - run: pnpm --filter web exec vite build -c test/local/vite.config.ts
        env: { PRACTICE_SITE: "${{ github.workspace }}/dist/practice" }
      - uses: actions/upload-pages-artifact@v5
        with: { path: dist/practice }
  deploy:
    needs: build
    runs-on: ubuntu-24.04
    permissions: { pages: write, id-token: write }
    environment: { name: github-pages, url: "${{ steps.page.outputs.page_url }}" }
    steps:
      - id: page
        uses: actions/deploy-pages@v5
```

The owner's steps: in the repo settings choose Pages, source "GitHub Actions"; start the workflow by hand; open the page in a clean browser; then link it in the README. The workflow itself was never run.

## When the old computer holds something that we did not type

- An old computer is looked at before it goes, every file of it, and also right before our first key. Our entry explains one new customer at the end with our number and our words, the count and the day in the head of that file, and its index. Everything else is not ours.
- When something is not ours, or nobody can look any more after typing began, nothing is saved and nothing is typed again by itself. One step in the browser's database keeps three things: the last good book, the old computer's files exactly as they were found, and the entry as "Could not tell". They stay after a reload, after a cut and for the next tab, and all other entries wait.
- Then a person decides: "Keep it" goes on with the files as they were found, "Put it back" with the last good book. That is one step too, and only it throws the other one away. An answer counts only for the question that the person saw, and only while the kept book is the same. Every button after which something is typed, put back or given up waits until its question stood there for one second. A press counts only when it began on this question after that second, so the second tap of a double tap, or a key that is held down, never answers the next question. When the page was busy and hears late of a press, the time of the press counts. Each finger counts alone, and after an answer the second begins again. What changes while a question stands, such as the number of entries in it, makes it another question. A test goes through all files of the page and finds a button without this guard. Files with a broken file in them cannot be kept: the checker would let no entry be saved from there any more. "Put it back" needs no free storage.
- When files are kept that were found, every entry that is not saved is looked up in them, also one that was given up, and one that only this phone wrote down. An entry that can be in there is not called saved, and it is not typed again by itself. A person looks at the old screen. After "It is not there" and "Try again" the copy looks into its own book once more. When a customer with the very same words is in it, nothing is typed and the page asks again, with the line "A customer with the same words is in the book." So a second customer with exactly the same words goes in through the form as a new entry, and not this way. When only some of the words are the same, the person is believed. What was said about one book does not count for files that were found and kept later. An entry that waits for a person stays in the list of this phone until it is settled, or until the person says "It is there", however many come after it.
- "Saved" is never remembered. After every new book the page works out again whether the record of each entry still stands in it as it was saved. When it does not, the page says "The record is no longer in the kept files." or "The record was changed at the old program.", and shows no proof sheet for it.
- Every step that changes something waits in one queue: a save, an answer, the start after the plug, the book of another tab. Only the plug itself goes at once. A step that fails says why, and the next one goes on.
- Pulling the plug on the page reads the old computer's files in the same moment. When they hold nothing but our work, the entry is typed again. Closing or reloading the page in the middle of an entry leaves nobody to look, so the person is asked once: "Try again".

What it cannot see:

- Somebody who works at the old computer after our last look, when that computer is then lost: the page is closed or crashes, also in the short moment before the files that were found are written down, or its files cannot be read. That work is gone. When typing had begun, the entry says "Could not tell". When the files of a computer without an entry cannot be read, the page says so and asks. When a page that only stood open is closed or crashes, nothing tells of it.
- What is wrong inside the index, when the second old computer still finds our customer with it.
- Whose word it is, when one is wrong. A fault of the disk and a person at the desk look the same, so both are asked about.
- A browser without room, or whose storage fails in that moment, cannot write the question down. It stays open in that tab only.
- An entry that was typed by hand with one wrong letter in the name, under another number. Nothing tells that it is the same customer.

In the page as it ships nobody can type at that old computer: only our own driver presses keys there. These rules are for the day when somebody can, and they are tested.

### The model

`apps/web/test/local/model.ts` plays two entries with the real book, the real checker and the real database code. Only the old program is a stand-in. At chosen moments somebody types at the desk, also into the record that we saved, or deletes it. The plug is pulled, the page loads again, another tab goes on, a screen or a disk cannot be read, an old computer starts slowly or not at all, the storage fails once, or the page leaves the book and comes back. Then a person taps, also twice on an answer and two things at once, and while the answer runs the same things can happen. After every step it asks:

- Is our entry in the book more often than it was asked for?
- Is work of the desk, or a question, gone without an answer?
- Does everything that the page calls saved stand in the kept book as we typed it, after a full check?
- Does the line stand still and ask nobody?
- Does the page know of every entry that is kept, and does an old computer start after the page has left?

`model.test.ts` plays the orders that three reviews found and 200 random ones. Some things need several steps in a row that hardly ever fall together, like an entry that is given up and then typed by hand. So one of three random orders begins with two failed tries, and one of three with two plugs. `MODEL_ORDERS=2000 MODEL_FROM=1000` plays others.

It does not cover everything. It has one shop book, two entries and one other tab, which opens, saves and closes while this one waits. A storage that stays full, the words on the page and the real program are tested elsewhere (`desk.test.ts`, `steps.test.ts`, `given-up.test.ts`, `practice-question.test.tsx`, `double-tap.test.tsx`, `opening.test.ts`, `browser.mjs`). An earlier model met nothing new while an answer ran, and was green with four faults in exactly that place.

Two more tests in `browser.mjs`, with the real program:

| Test | What it does |
|---|---|
| `pulled_plug_reads_the_disk` | Pulls the plug at four moments. The files can be read each time, so each entry is typed again by itself and is there once |
| `desk_work_is_kept` | Files that our entry does not explain, in the customer file and in another one. Nothing is typed, a reload loses nothing, and the person takes one of the two books |
