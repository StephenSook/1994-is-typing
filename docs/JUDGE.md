# For a reviewer with two minutes

**Fill in a short form on your phone. A real 1994 program types it in by itself.**

Other tools can show an old program on a phone, and some redraw it. Mine gives you one short form, types it into the unchanged program, and says Saved only after a separate check finds the record in the program's own file.

Today that whole path works in your browser, as a practice copy. The path through AWS was tested in parts and is not joined yet.

## Live link

<!-- LIVE LINK: replace the next line when the page is deployed -->
**Preview: https://preview-nbt4--1994-is-typing.amplify.app** The final address will stand here when it opens.

## Try it in 60 seconds, no account

1. Open the link and press **Start practice**. The real program starts in your browser, about 0.9 MB.
2. One example types itself in first. Press **Your turn**, **Use an example** and **Save**. Watch the old program's boxes fill.
3. Read the answer: "Saved in this browser". It comes after the file check, not before.
4. Open `/proof/` on the same address. Every result and the worked cost estimate show with scripts off. Turn scripts on to change the estimate or compare two DBF files in your browser.

The page is on a [preview address](https://preview-nbt4--1994-is-typing.amplify.app) now. There the old program runs in your browser, because the old computer on AWS is not connected yet. To run the same on your own computer: `pnpm install`, then `./scripts/proof-run try`.

## Where to look

| What you judge | Where the evidence is |
|---|---|
| A new idea, and AWS used well | [One typed entry followed from form to file](../packages/contract/recorded/flows/sccv-add-customer.json), [the machine that wakes on the same screen](spikes/2b.md), [the model of the save rules](../spec/Save.tla) |
| Built well, runs reliably | [110 kills, 0 lost, 0 doubled, on one Mac](spikes/2c.md), [310 questions about who may see what, 0 wrong answers](spikes/2e.md), [CI](../.github/workflows/ci.yml), [how to run it](../AGENTS.md) |
| Useful to real people | [5 real shop programs, with maker and year](../programs), [the phone form](../apps/web/src/phone). No shop has used it yet |
| A clear story | [The look and its reasons](look/BRIEF.md). The film and the article are not made yet |

Every number, its source and its limits: [proof/numbers.json](proof/numbers.json).

## How each AWS part is used

| Part | Its job | File | State |
|---|---|---|---|
| Lambda MicroVMs | One small machine for one shop. It runs the old program, sleeps, and wakes on the same screen | [spikes/2b/setup.sh](../spikes/2b/setup.sh) | Tested on AWS, not joined to the page |
| Amplify database and Data API | Keeps the line of entries and decides who sees what | [spikes/2e/app/migrations](../spikes/2e/app/migrations) | Tested in a test app |
| Amplify sign-in | Owner and staff. Guests need none | [spikes/2e/app/amplify.jsonc](../spikes/2e/app/amplify.jsonc) | Tested in a test app |
| Amplify Hosting | Serves the page | [amplify.jsonc](../amplify.jsonc) | Live on a [preview address](https://preview-nbt4--1994-is-typing.amplify.app), the final address is not open yet |
| S3 | Holds the machine's image now. Each checked copy of the shop's file later | [spikes/2b/setup.sh](../spikes/2b/setup.sh) | The copies are not built |

## What does not work yet

- No entry has gone from a phone through AWS to the file as one piece.
- No real phone and no real shop has used it.
- The practice copy runs one program, SCCV, and adds customers. Six other old programs were tested apart, with new records only: [three with forms in Portuguese and English](spikes/2a.md) and [three with forms in Portuguese, German and Dutch](spikes/w5.md). For two of them a person has to settle the licence before we may share them. Changing, deleting and undoing are not built.
- No app reads an old screen through the camera. We built a reader and took it out: [in a drawn picture it gave a wrong letter and was sure of it](spikes/eye.md). It has not seen a real photo.
- Our host cannot set security headers for a site made of plain files, so another site could show ours in a frame. The rules for scripts are inside the pages.
