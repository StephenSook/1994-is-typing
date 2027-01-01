# Phone and desktop follow-up

The [generated report](../../../docs/results/grid.json) identifies the page
build as b733904. See the same paths at 5aceb43 for the earlier six-width grid.
The follow-up adds landscape, the seated desktop and a simulated keyboard.
The two totals cover different sets of views.

## Reproductions

The first 13 tests in [layout-review.spec.ts](../tests/layout-review.spec.ts)
failed against an independent build of 5aceb43. The repairs and the first
canvas and focus probes are in dbf4117. The shard checks, additional views
and handling of empty canvases before the first keystroke are in e919598.
A further test caught Save moving as the field lost focus in e919598.
It passed on 5aceb43. The correction in b733904 keeps the document layout
stable on short phones and waits for the seated desktop to finish fading in.

| Test | Cause | Repair |
| --- | --- | --- |
| typing and refused fit | The bitmap width grew with the font even when the form could not grow. | PixelText measures the space remaining in the line and switches to wrapping text. |
| typing and refused use system ink | Forced colors changed the backing but could not change painted pixels. | Show the same words as text using CanvasText. |
| Saved strip | A shallow crop showed an arbitrary band. | Hide the picture for a compact Saved answer. Keep steps and active keyboard controls. |
| Saved order | The flex order differed from document order. | Render the keyed footer before the header when the container is narrow in rem. Put the Example label before its answer. |
| tall field | Opposite edges competed for too little space. | Align to the top when both edges cannot fit. Test five sizes and a fractional offset. |
| replacement row | The observer stayed on removed elements. | Observe the current form children again when they change. |
| viewport shrink | The layout viewport ignored the keyboard. | Watch visual viewport height, offset and scroll. Leave space for the sticky footer. |
| seated steps | An absolutely positioned card contributed no height to the window. | Put the card in flow in the seated program glass. |
| normal preview | Focusing a field moved its example by 12px. | Keep the normal baseline and limit the extra clearance to stacked rows. |
| planted canvas and footer | Text ranges miss bitmaps. Hit testing alone can miss a footer. | Read painted pixels and clipping bounds. Intersect the focused field with the sticky footer even when clicks pass through. |

Five malformed cases in [identity.test.ts](identity.test.ts) were accepted
as measurements by the earlier report. They are now rejected before output.
Every measurement records the page's language and commit, actual viewport
sizes, text scale, media settings, shard, group, state and variant index.

## Normal text

I compared the new 390 by 844 captures with the previous run. In all 20
languages the area from y=267 through 569, including the form fields, matched
pixel for pixel. The complete frames differ, including the animated cursor
and check. The normal program framing stays as it was.

At normal size these changes remain for specific reasons.

- The focused input paints above the adjacent preview for hit testing.
  The preview stays put. The old-style renderer loads with the other deferred
  fields to keep the first scripts under 90 KiB. Plain text is available first.
- Long labels wrap if they would lose letters. Forced colors use system ink
  at every size. Ordinary text that fits keeps the original dots.
- The phone keeps its grid row when the picture is absent. On short phones
  the document scrolls. A keyboard that shrinks the visual viewport gives
  the active field space by temporarily hiding the picture. Desktop
  steps take up space even when there is no picture.
- The scroll helper tracks replacement rows and aligns a field that cannot
  fit. The footer moves only when the form matches the compact query.

## Reading the failures

The report counted 53,676 cases once each. Of these, 46,951 passed.
All 6,725 flagged cases (6,560 seated and 165 landscape) have a target below
44 by 44. The other categories overlap those cases.

- The seated desktop has 18px close buttons and 28px title buttons in
  look/desktop/office.css. The close button also has an extended pseudo-element.
  The grid reports the button rectangle. Landscape exposed a room object
  measuring 39.34375px wide.
- German, Ukrainian and Bulgarian desktop icon labels intersect. The desktop
  proof window also reports clipped parts after wake replies. These are
  separate from the standalone proof page.
- The English candidates in the seated windows are the prescribed draft
  Saved gloss in LineWindow and the stand-in receipt device named Phone
  in FilesWindow. Both remain visible in the raw findings.
- The Arabic keyboard shard timed out at startup and completed on a rerun
  with the original limit. All observations in this report come from the
  final build. There are no omitted or repeated cases.

The display tests use the built page with a stand-in and replayed states.
The simulated viewport is not a physical keyboard. Document order and focus
measurements do not certify the speech output of a particular screen reader.

## Build and suite

With the commit included in both builds, the gzip totals in bytes were

| Build | Live scripts | Offline scripts | Styles |
| --- | ---: | ---: | ---: |
| 5aceb43 | 92,155 | 92,143 | 7,366 |
| b733904 | 91,968 | 91,962 | 7,330 |

The Chromium suite passed 144 of 146 tests including all 14 layout review
tests. Both software rendering checks at room.spec.ts line 180 exceeded
the 200 ms limit (387.5 and 311.8 ms). No limit changed.

Chromium, Firefox and WebKit each passed all 60 direct Saved checks
on b733904 at double text size (20 languages and three phone widths).
