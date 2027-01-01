# What to change first

Paths below start at apps/web/src unless marked otherwise. The measurements are in
[the generated grid](../../../docs/results/grid.json). Use the fault strings there
for the exact selectors. These are proposed changes only.

## Shop

- **Saved falls below the phone.** phone/view/phone.css:181 stops pinning the
  footer below 18rem. At double text size, keep just the verdict in a compact
  sticky region. Let the receipt and next actions scroll. Reduce the space taken
  by app/app.css:87 when necessary. Keep the check and words together.
- **Starting after a restricted snapshot.** desk/machine.ts:11 uses the presence
  of a picture to decide whether the machine is on. For no_screen use a current
  connected snapshot with power on and show the text steps. Keep the picture and
  bytes private.
- **Text cut off in the phone.** phone/view/phone.css:63-71 and 84-88 need
  wrapping notes, shrinkable text columns and overflow-wrap anywhere for long
  words. Stack action pairs when the labels need two rows. Give multiline answer
  titles more leading where the text ranges touch.
  In phone/view/phone.css:169 let recent status labels shrink and wrap onto
  a second row.
- **Room and strip.** app/app.css:58-60 packs the title and subtitle together
  and crops them when the room moves. Keep the sign within the visible room
  and allow a full line for the title. In desk/room-view.css:41 let tape
  captions wrap and the row grow. Reduce the side padding in desk/old-glass.css:9
  and size the wake card to its list instead of clipping it at app/app.css:87.
  In local/offer.css:12-16 let the practice offer expand the strip to fit its
  heading and license links.
- **Contrast.** For the tape links, controls and silence message use solid
  backgrounds paired with readable foregrounds in desk/room-view.css:9-15,40
  and desk/old-glass.css:6. Use system color pairs in forced colors. Check the
  transparent copy layer in look/crt/crt.css:12-20. Keep it transparent over a
  working canvas even in forced colors, retaining the visible fallback.
- **English verdicts.** words/format.ts:30-31 appends English for draft Saved,
  refused and unsure. Finish and approve these translations to retire the
  draft glosses required by docs/plan/TASKS.md:270. Review other token matches
  with a speaker before changing text. A word such as "in" can be local.

- **Keyboard labels.** desk/OldKeys.tsx:44 passes English key names straight
  to assistive technology. Translate the arrow labels and provide localized
  accessible names for keycaps while keeping the original keyboard codes.
  In contrast, learn/Others.tsx:15 renders program names. Ignore those matches.

## Proof and learner

- **Critical table fault.** proof/Guide.tsx:24 puts a link in the caption.
  Axe reports an unexpected link under the table. Move the link just before
  the table and leave plain text in the caption.
- **Comparison button.** Give proof/proof.css:201 a minimum height and width
  of 44px. The measured height was 41.59375px at normal size.
- **Proof overflow.** Let source links wrap at proof/proof.css:179 and allow
  long heading words to break at line 73. Stack cost labels and inputs at
  line 192 when the frame is narrow. Use a solid system color pair for the
  skip link at line 37.
- **Proof text.** Use fewer columns for enlarged byte cells at proof/proof.css:130.
  Check line spacing for headings at lines 42 and 73. The clipped table heads at
  line 134 are intentional screen reader labels. Keep those labels accessible.
- **Learner overflow.** In learn/learn.css:35-37 give the intro a shrinkable
  column, allow words to break and increase heading line height. Wrap count
  rows at lines 108 and 149. Allow copy labels at line 64 to span two lines
  instead of truncating them.

## Console

- The browser requests /favicon.ico and gets 404. Supply the icon in the build
  or declare a valid icon in apps/web/index.html:9, apps/web/learn/index.html:9
  and apps/web/proof/index.html:9.
- Chromium also logs the simulated HTTP errors requested through
  phone/backend.ts:72. Keep the status codes for these cases and distinguish
  them from unexpected failures when reading the report.

Text ranges measure line rectangles. Adjacent rectangles in the same heading
can touch without ink colliding. Check those candidates before changing leading.

## Art review

I compared the Saved picture at 390 by 844 with its double-text counterpart
for each language below. These were the ordinary color and motion settings.

- en, pt-BR, es, fr, de, it, nl, pl, cs, hu
- tr, el, ru, uk, bg, sr, he, ar, fa, hi

I would reject the double-text composition. The customer heading takes the
first reading position, the DOS strip keeps its full height and the person
who just pressed Save has to hunt for the result. Often the only clue is a
green tick at the bottom edge. In Turkish and Serbian even that clue disappears
as the postcode explanation wraps. Prioritize the result over the form heading.

At normal size the green panel groups the answer and the next action clearly.
The second verdict in English competes with the local one. In Arabic and Persian
it also changes reading direction in the boldest line. The modern form mirrors
while the old menus keep their order. The old program title runs off the right
edge above them. Frame the old picture at a scale that fits its title, or crop
deliberately around the active area with an obvious way to see the whole screen.
Keep the top controls legible as text grows. Their fixed lettering looks
especially small next to the enlarged form.
