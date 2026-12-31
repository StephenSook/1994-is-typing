# For a reviewer with two minutes

**You fill in a short form on your phone, a real 1994 program types it in by itself, and the phone says Saved only after a separate check finds the record in the program's own file.**

Other tools can show an old program on a phone, and some redraw it. Mine gives you one short form, types it into the unchanged program, and says Saved only after a separate check finds the record in the program's own file.

## Live link

<!-- LIVE LINK: replace the next line when the page is deployed -->
**Not deployed yet. The link will stand here.**

## Try it in 60 seconds, no account

1. Open the link and press **Start practice**. The real program starts in your browser, about 0.9 MB.
2. Fill in the form and press **Save**. Watch the old program fill its own boxes.
3. Read the answer: "Saved in this browser". It comes after the file check, not before.
4. Open `/proof` on the same address. It works with scripts turned off.

Until the link is live, steps 1 to 3 run on your own computer: [how the practice copy works](spikes/practice.md).

## Where to look

| What you judge | Where the evidence is |
|---|---|
| A new idea, and AWS used well | [One typed entry followed from form to file](../packages/contract/recorded/flows/sccv-add-customer.json), [the machine that wakes on the same screen](spikes/2b.md), [the model of the save rules](../spec/Save.tla) |
| Built well, runs reliably | [110 kills, 0 lost, 0 doubled, on one Mac](spikes/2c.md), [310 questions from the wrong people](spikes/2e.md), [CI](../.github/workflows/ci.yml), [how to run it](../AGENTS.md) |
| Useful to real people | [4 real shop programs, with maker and year](../programs), [the phone form](../apps/web/src/phone). No shop has used it yet |
| A clear story | [The look and its reasons](look/BRIEF.md). The film and the article are not made yet |

Every number, its source and its limits: [proof/numbers.json](proof/numbers.json).

## How each AWS part is used

| Part | Its job | File | State |
|---|---|---|---|
| Lambda MicroVMs | One small machine for one shop. It runs the old program, sleeps, and wakes on the same screen | [spikes/2b/setup.sh](../spikes/2b/setup.sh) | Tested on AWS, not joined to the page |
| Amplify database and Data API | Keeps the line of entries and decides who sees what | [spikes/2e/app/migrations](../spikes/2e/app/migrations) | Tested in a test app |
| Amplify sign-in | Owner and staff. Guests need none | [spikes/2e/app/amplify.jsonc](../spikes/2e/app/amplify.jsonc) | Tested in a test app |
| Amplify Hosting | Serves the page | [amplify.jsonc](../amplify.jsonc) | Set up, not live |
| S3 | Holds the machine's image now. Each checked copy of the shop's file later | [spikes/2b/setup.sh](../spikes/2b/setup.sh) | The copies are not built |

## What does not work yet

- No entry has gone from a phone through AWS to the file as one piece.
- No real phone and no real shop has used it.
- It only adds new records. Changing, deleting and undoing are not built.
- The cash register from 2001 takes a new item, but our file check still refuses its file.
- The camera reader has not seen a real photo. It refused all 21 hard test pictures.
