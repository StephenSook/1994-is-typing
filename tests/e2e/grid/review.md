# Saved at 390 by 844

I compared the original and repaired pictures at 100% and 200%, side by side
for each language. All use ordinary colors and motion. The original pictures
are from the first grid, before the translation updates on main. For example,
the Polish name label gained a line and the French action changed.

- en, pt-BR, es, fr, de, it, nl, pl, cs, hu
- tr, el, ru, uk, bg, sr, he, ar, fa, hi

At 100% the green panel still groups the result, receipt and next action.
At 200% the original screen ended near the tick. In Turkish and Serbian even
the tick could disappear. The shorter strip now leaves the top of the form
for the green panel. The first thing I can read after saving is the result.
The large tick on its own line costs some height but leaves the full width
for German and Greek. The Arabic, Hebrew and Persian layouts put the tick
at the right and keep the program menus in the original order.

I would still reject the accidental crop through the program title. Keeping
the whole monitor shows the footer too, but spends the most height on the
old program. I prefer a closer frame showing the whole title and omitting
the footer. A third, short frame keeps just the title and menu in view.
These are studies only. The normal strip is unchanged.

The English gloss can have as much weight as the local verdict and can take
a whole line in Dutch, French and Hindi. The change in reading direction
is particularly conspicuous in Arabic and Persian. The gloss stays by design.
The fixed top bar looks small beside the enlarged type.

## Reading the two runs

The [generated grid](../../../docs/results/grid.json) has the new measurements.
For the original counts read the same file at a4dad87. Counts include repeated
symptoms across media settings and can overlap. They are not counts of distinct
bugs. In particular the original Saved count covered only 390px.

- The first grid used line rectangles. Arabic marks and Latin descenders on
  the room sign can occupy the same rows without touching. The new probe
  compares glyph bounds and checks intersecting runs with canvas alpha masks.
  The room must finish loading before the wide controls can be measured.
- Screen menus, program names, literal key legends, approved draft glosses
  and words shared with the local catalogue account for many English matches.
  The translated portion of a key name is still checked. The token test cannot
  establish that a translation is idiomatic or catch words outside its vocabulary.
- Only the requested HTTP status on the simulated door is expected. Other
  resources, including the icon, still count as errors.
- The contrast probe reads the backing pixels in a second screenshot with
  the ink hidden. It targets the flagged controls and labels. The complete
  grid also runs axe on every case, including visible proof frames.
- The new screen-reader names initially failed the axe label check.
  Voice commands need the literal key label as well as a localized name.
  The focused postcode preview also needed extra clearance in Firefox and
  WebKit. These checks use actual submissions with enlarged text.

## Triage by file

Paths below start at apps/web/src. The numbers are affected cases in the
original report. The replacement report has zero flags for these categories.

| Original symptom | Cases | Change |
| --- | ---: | --- |
| Saved out of view at 390px | 80 | phone/view/phone.css:227 orders the answer first at large type. app/app.css:98 gives back strip height. |
| Starting after a restricted snapshot | 906 | desk/machine.ts:11 uses the current power and connection. desk/OldComputer.tsx:28 renders completed steps. |
| Note, tape, card and offer clip candidates | 616, 11126, 554, 48 | phone/view/phone.css:222 wraps narrow notes. desk/room-view.css:41 wraps labels. desk/desk.css:89 lets cards grow. |
| English keyboard matches | 608 | desk/OldKeys.tsx:49 uses the printed key and localized name. words/en.ts:244 begins the new keys. |
| Unexpected table child | 48 | proof/Guide.tsx:23 puts the source link above the named table. |
| Short comparison button | 24 | proof/proof.css:208 gives both dimensions a 44px minimum. |
| Horizontal scroll on proof | 8 | proof/proof.css:186 wraps sources and the tool grid shrinks. |
| Horizontal scroll on learner | 60 | learn/learn.css:36,107,149 let headings and counts wrap. |
| Missing icon | 21168 | apps/web/policy.ts:69 links the local monitor on every built page. |
| Simulated resource errors | 5808 | Match exact door endpoint and response in the audit. |
| Axe contrast | 13124 | Use system color pairs for tape labels, silent status and proof skip link. |

The 320px and 1440px paired screenshot checks covered five tape labels, the
silent status and the focused proof skip link in ordinary and forced colors.
In the comparison run the minimum ratios were 9.68 and 7.10 before, 9.68 and
13.99 after. These were above 4.5, despite the original axe flags. An earlier
forced-color tape probe returned 1, which did not recur in the paired run.

The Chromium timing tests at tests/e2e/tests/room.spec.ts:180 exceeded 200ms
on both builds. The two maximum waits were 464.4 and 1166.5ms on the original
build and 373 and 873.6ms on the repaired build. They are separate from the
layout grid. Neither the slowdown nor the limit changed.
