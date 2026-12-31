# Look brief: 1994 Is Typing

Everything a person sees or hears is our own code, art, words and sound. Fonts are open.

**Two views (added Dec 30):** the monitor in the room shows the old program full screen. The office desktop opens in close view and fills the browser. See stage U in `docs/plan/TASKS.md`.

## Decisions (these win where part B differs)

1. **The office computer is a full old-style desktop.** Menu bar, striped windows with hard shadows, drag, icons, Jersey 20 letters, start-up show, screen saver, power line, colour themes, sleep and wake with the camera pulling back to the room.
2. **What the windows are for:** The old program (live), The line (jobs waiting), Shop files (history, download, restore), Learn a program, Proof, Will not work if..., Trash. The Trash joke is ours: it holds "Rewrite in the cloud, quote 2009.doc", and it always comes back.
3. **Themes change the desktop around the old program, never the program's own colours.** Its blue and red are the proof that it is real.
4. **The phone is the opposite:** new, white, quiet, Instrument Sans, one button. That contrast is the story.
5. **First view is the room at rest with both screens readable.** The start-up show plays inside the old computer while the real machine wakes, and it never hides a slow start or pretends to be ready.
6. **Toys, each with a true job or a small laugh:** lamp, power strip, order spike, printer, disk drawer, clock, counter bell, sticky note "DO NOT TURN OFF", and a shop cat asleep on the warm monitor that purrs when touched and wakes when the power is cut. All also work by keyboard. Phones keep Power, History, Receipt and the cat.
7. **No red button, knobs or fax machine.**
8. **Screen saver only on the desktop when no job is waiting.** It never covers a live job.
9. Keys: Esc goes back, M mutes, Z changes the view, T opens themes, N starts another entry when the last is settled. Letter keys work only when no field, question or old keyboard is in use, and can be switched off.
10. Amplify package: `@aws-amplifygen3/backend-client-js`, as the AWS user guide says. Write its exact version and licence in the table after the first AWS test.
11. SCCV's own files are dated May 1994. Show the program's own title screen and date as the evidence.
12. Status words on the phone: "Waiting", "1994 is typing...", "Checking the file", then by kind: "Saved. 1 new row.", "Saved. Record updated.", "Desk changes saved.", "Entry undone.", "Copy restored."; "The old program said no", "Could not tell. Please look at the screen."
13. Build order stands: a complete flat page first, 3D last. Every control is normal HTML; the room is decoration.
14. **No Start button (Dec 30).** The old screen is already typing one marked sample when the visitor arrives, live, or says "Starting the old computer". A thin strip under it shows the bytes that changed in the file.
15. **Other languages:** the phone turns around for right-to-left readers, the old screen never does. Words get 40% more room. Language slips on the desk are also normal buttons.

Small web tests the builder runs first: Portuguese letters in the Spleen font, js-dos frame size, sharp text at pixel ratio 1, 1.5, 2 and 3.

## Concept pictures (2026-12-30 19:43 EST)

Kept on Stephen's Mac: `room-view.png`, and the close view in four themes: `close-shop.png` (first choice), `close-ledger.png`, `close-amber.png`, `close-blue.png`. They are pictures, not the site. The old screen in them is a real capture. The room is our own Blender scene.

What they settle, unless Stephen changes it:
1. **First theme "Shop":** paper #fdfdfa, ink #12263f, desk #86b8b3 with #79ada8 dots, table head #e4efed. The desk colour comes from the old program's own blue-green, so the program looks at home.
2. **Sizes that fit at 1440 x 900:** program window 640 x 400 inside, "The line" and "Shop files" beside it at 330 wide, phone column 352 wide on the right.
3. **Title bars:** 22 px, striped only on the front window. Dots on the desk are soft (two close colours), so no ripples at browser zoom.
4. **Icons:** our own 16 x 16 set: old program, line, files, learn, proof, trash, plug, and a cat that sleeps on the program window.
5. **"What just happened" window:** one plain sentence on what the machine did last, and one on what is next.

Still open: the cat needs a better drawing, and the phone column has empty space below four boxes. Stephen picks in Task U0.

# PART B. BUILD BRIEF

All art, code, sounds and words are ours.

## B1. Scene

**One sentence:** a back office late in the day, an old computer still doing the work, and a new phone beside it that can reach it.

The room is a tool. Each object shows one true fact or does one real job. The task never needs any of them.

| Object | Its job | Its small joke |
|---|---|---|
| **Old computer** | Shows the live program | A sticky note: "DO NOT TURN OFF" |
| **Phone** | The form | It is the only new thing in the room |
| **Power strip** | Really stops the demo machine, to test recovery | The sticky note falls off |
| **Order spike** | One paper slip per waiting job. Slip leaves when its job is done | At 5 or more slips it leans |
| **Dot printer** | Prints a receipt from the real check: rows added, old rows unchanged | The paper keeps getting longer |
| **Disk drawer** | Opens the file history: download, look at earlier copies | One disk says "DO NOT LOSE" |
| **Desk lamp** | Light or dark room | The pull chain keeps swinging |
| **Wall clock** | The visitor's real time. A flat layer drawn once a minute, so the room can rest | Set right, unlike the VCR below it |
| **Counter bell** | Fills the form with a labelled example | Ring it 3 times and it says "Coming!" |

Keep these nine, the shop cat and the disk rack (each disk is one tested program with its country and year). No dog, globe, suitcase, travel posters or plant. Two rules:
- Every object also has a normal button in a small "Desk" menu.
- An object with no true fact to show stays still. The printer never prints an invented count.

## B2. Putting the live picture on the screen

**Use a flat canvas at rest, and a 3D texture only while the camera moves.**

1. **One source canvas.** Draw the program at its true size: 80x25 cells of 8x16, so 640x400.
   - Server machine: receive letters and colours for each cell, and draw them with a bitmap font. Small data, always sharp. Task 2a proves it.
   - Browser copy (js-dos): the same cells, colours and cursor as the server. Prove it in the first browser test (Task 12). If it gives only a picture, settle that before U2.
2. **Rest view.** The monitor faces the camera squarely, so the glass is a true rectangle. Put a normal `<canvas>` exactly over it.
3. **Replaced on Dec 30 by task U2:** pick the Spleen size that fits the pixel ratio (8x16, 12x24, 16x32), so letters stay 8 wide and sharp at 1.5 too. Old text: **Whole pixels only.** Let `k` be the largest whole number where `640 * k` fits the glass in device pixels. CSS width is `640 * k / devicePixelRatio`. Use `image-rendering: pixelated`. Fill the rest with black border, as real monitors did.
4. **Camera moves.** Hide the flat canvas and use the same source as a three.js `CanvasTexture` on a slightly curved glass mesh (`SRGBColorSpace`). Set `needsUpdate` only when a new frame arrives. Swap on the first and last frame of the move.
5. **No drift on the monitor.** Mouse drift moves only the blurred back wall, 6 px at most. If the monitor drifts, text shimmers.
6. **Effects are light:** scan lines at 4% black on whole device pixels, one glass shine at 40% strength that never crosses the text rows. No roll and no flicker while text is changing. A "Plain screen" switch removes everything.
7. **Close up.** Click the screen: the picture grows by the rule of task U2, .5 s. Esc returns.
8. **Read it aloud.** Next to the canvas keep a hidden text copy of the current row, updated once per field, not once per letter.
9. **Light spill.** Average the source canvas to one colour at 2 updates a second and tint the desk glow. It is driven by the real program.

Minimum letter size: 8 CSS px wide on every layout.

## B3. The first 10 seconds

Times after 1.5 s depend on the real machine. Never cover a slow start with a fake boot. The browser copy started in about 3 s in our earlier test (from our notes). Server wake time is not measured.

| Time | Screen | Sound |
|---|---|---|
| 0 to .3 | Still picture of the desk and a working form. The cursor is not forced into a field | None |
| .3 to .7 | Old screen opens from a line. The program's real start shows | None before a tap |
| .7 to 1.5 | Room swaps from still to live 3D, 200 ms fade, same view | |
| 1.5 to 3 | The real program reaches its menu. The status says "Ready" only when it is | |
| 3 | One pulse on "Use example" if the form is still empty | |
| 4 | Visitor taps "Use example" or types | Soft tap |
| 5 | Taps **Save**. The button presses in 90 ms. A paper slip lands on the spike | Tap, paper |
| 5.2 | Phone: "Waiting" then "Typing". The old program starts filling its own boxes | Key clicks, one per real letter |
| 6 to 9 | The phone field being typed is marked as the same box fills on the old screen. **This is the wow** | Clicks, disk noise on save |
| 9 to 10+ | "Checking the file", then "Saved". The printer prints the receipt | Ding, printer |

- If Save is tapped before the machine is ready, keep the job and show "Waiting for the old computer".
- Our one local run took 7.5 s for 12 fields, 4 s of it pauses for screenshots (from our notes). So use a 4 field example. Do not promise 10 s until it is measured on AWS.
- The camera does not move during typing. The eye needs both screens still.

## B4. Layouts

**1440x900**
- Top bar: 56 px. Shop name left. Desk menu, sound and light switch right.
- Glass 680x440 at x 150, y 170. Picture 640x400 inside it.
- Computer body about 780 wide, x 100 to 880. Desk edge at y 690.
- Phone 360x740 at x 980, y 96. Screen area 336 wide, 16 px side padding.
- Spike and printer sit between and in front. Power strip lower left. Nothing overlaps either screen.

**1280x800**
- Glass stays 680x440, at x 72, y 130. Body x 22 to 802.
- Phone 348x680 at x 868, y 72.
- Clock and lamp crop off first. The two screens never shrink.

**390x844**
- No drawn phone, because the visitor is holding one. The form is the page.
- Header 0 to 48.
- Live strip at y 56, 208 high, 16 px free on each side where possible: as many whole 8 px columns as fit (44 at 390 wide, 41 at 360) by 13 rows. It follows the box being typed. Tap for the whole screen in landscape.
- Form from y 284. 16 px text and 52 px inputs, so iPhone does not zoom in.
- Save fixed at the bottom: 56 px high, 16 px margins, plus the safe area.
- While the keyboard is open, the strip folds to one 36 px status line. On Save the keyboard closes and the strip opens.
- One row of small desk buttons below the form: Power, History, Receipt, the cat. **Phones keep the good parts.** No 3D here: use a still.

Between 768 and 1100 wide: monitor on top, form below, no 3D. Below 768: phone layout.

## B5. Colour tokens

Contrast is MEASURED by formula, not on a rendered page.

| Token | Hex | Used on | Contrast |
|---|---|---|---|
| `ground` | #f6f5f0 | Phone page | |
| `card` | #ffffff | Fields | |
| `text` | #1c1e1b | card / ground | 16.8 / 15.4 |
| `text-muted` | #5b6058 | card / ground | 6.4 / 5.9 |
| `field-line` | #7d8279 | card | 3.9 (needs 3) |
| `action` | #0b5d4b, white text | Save | 7.8 |
| `action-press` | #084838, white text | Save pressed | 10.5 |
| `ok` on `ok-bg` | #0b5d4b on #e2f1eb | Saved | 6.7 |
| `warn` on `warn-bg` | #7a4a00 on #fff1d6 | Not confirmed | 6.7 |
| `stop` on `stop-bg` | #9b1c1c on #fde8e6 | Refused | 6.9 |
| `focus` | #1f5fd1 | card / ground | 5.8 / 5.3 |
| `room` | #1d1a16 | Room bar | |
| `room-text` | #f3efe6 | room | 15.1 |
| `room-muted` | #c4bcae | room | 9.2 |
| `room-focus` | #ffd27a | room | 12.2 |
| `led-on` / `led-wait` | #6ee7a8 / #ffb84d | room | 11.3 / 10.1 |

- **Never recolour the old program.** Its blue, red and teal are the proof that it is real. Themes change only the desktop around it.
- Every state has an icon and a word as well as a colour.

## B6. Fonts

| Font | Use | Licence | Size |
|---|---|---|---|
| Instrument Sans variable | All modern text. 16 body, 14 labels, 13 minimum, 28/32 title, weights 450 and 600 | SIL OFL 1.1 (SOURCED) | 29,248 bytes, Latin woff2 (MEASURED) |
| Spleen 8x16, version 2.3.0 | Old screen cells and the paper receipt, drawn as a bitmap | BSD 2-Clause (SOURCED) | One small image, cap 12 KB |
| Caveat 700 | Handwriting, baked into textures only | SIL OFL 1.1 | 0 bytes on the page |

- Spleen says it fully supports code page 437. Our sample program is in Portuguese. **Check its accents first**, because a Portuguese program may use code page 850 or 860.
- Jersey 20 is for the old office desktop only. The phone uses Instrument Sans, the program uses Spleen. Spleen 8x16, 12x24 and 16x32 hold all Portuguese and German letters (checked in its files). For Hebrew, Arabic, Greek and Cyrillic screens draw the emulator's own shapes for that table.

## B7. Motion

| Token | Time and easing | Use | Reduced motion |
|---|---|---|---|
| `press` | 90 ms, `cubic-bezier(.2,0,.2,1)` | Buttons, down 1 px | Colour change only |
| `swap` | 160 ms, `cubic-bezier(.2,0,0,1)` | Status text | Instant |
| `sheet` | 240 ms, `cubic-bezier(.2,.8,.2,1)` | History, receipt | 100 ms fade |
| `screen-on` | 380 ms, `cubic-bezier(.25,.7,.25,1)` | Line, then open | Instant |
| `screen-off` | 280 ms, `cubic-bezier(.6,0,.9,.4)` | Collapse to a line | Instant black |
| `lean-in` | 500 ms, smooth curve blended by ratio | Click on the screen | Instant cut |
| `lean-out` | 560 ms, same | Back | Instant cut |
| `slip` | 320 ms, falls, 4 px settle | Job joins the queue | Number changes |
| `print` | 60 ms per line, stepped | Receipt | Whole receipt at once |
| `drawer` | 420 ms, `cubic-bezier(.3,.9,.3,1)` | History | Panel opens |
| `chain` | 1.4 s damped swing | Lamp | Still |
| `field-link` | 120 ms on, stays until the next box | Matches the two screens | Same, it carries meaning |

- Only one thing in the room moves by itself at a time. While the program types, everything else holds still.
- Reduced motion also stops drift, dust and any idle loop.
- The program's own letters still appear in reduced motion. They are content.
- Screen saver only on the idle desktop, with no job waiting or running.

## B8. Sounds, all made in code

Signal path: sound, then its gain, then master gain, then a limiter (`DynamicsCompressor`, threshold -12 dB, ratio 12), then out. "Noise" means a shared 1 s white noise buffer. Decays are exponential to .001. These recipes are my design and have not been listened to: tune by ear.

| Sound | Recipe | Random | Trigger |
|---|---|---|---|
| **Key click** | Noise 14 ms, bandpass 3100 Hz Q 1.6, gain .16. Triangle 190 to 120 Hz, 22 ms, gain .09. Release tick 38 ms later: bandpass 4600 Q 2, 6 ms, gain .05 | Pitch +/-8%, gain +/-20%, pan +/-.15 | **One per real letter seen on the old screen**, 24 a second at most |
| **Space or Enter** | Same, bandpass 1700, triangle 130 to 80 Hz, 40 ms, gain .14 | +/-5% | Space, Enter |
| **Disk noise** | 3 to 7 knocks, 45 to 95 ms apart: square 95 Hz 18 ms through bandpass 700 Q 3, gain .10, plus noise bandpass 1500 Q 2, 10 ms, gain .05. Under it, saw at 58 Hz, lowpass 180, gain .02 | Count and gaps | A real file change, never a timer |
| **Saved ding** | Sines at 1318, 2637 and 3955 Hz, gains .12, .05, .02, 3 ms attack, decays 900, 500, 250 ms. Noise tap 4 ms at 6000 Hz, .04 | Pitch +/-.5% | Only at "Saved" |
| **Power cut** | Click: noise 10 ms bandpass 2200, gain .3. Saw 120 to 28 Hz in 450 ms, lowpass 900 to 120, gain .14. Then the hum is gone | Fixed | Power strip off, machine confirmed stopped |
| **Power back** | Switch click. Sine 60 Hz to .03 in 250 ms. Triangle 380 to 1900 Hz in 300 ms, gain .015. One beep: square 1000 Hz, 110 ms, lowpass 2400, gain .06 | Fixed | Machine confirmed running |
| **Drawer** | Noise 380 ms, bandpass 420 to 780 Hz Q .8, gain .10, tremble 23 Hz at 40%. End thud: sine 95 to 55 Hz, 90 ms, .18 | Speed +/-6% | Open. Reverse to close |
| **Switch** | Noise 9 ms, bandpass 2700 (on) or 2100 (off) Q 1.2, gain .22. Triangle 340 to 170 Hz, 28 ms, .08 | +/-3% | Lamp, light switch |
| **Paper slip** | Noise 120 ms, highpass 2400, gain .05, two humps. Tap at 110 ms: sine 220 Hz, 20 ms, .06 | +/-10% | Job joins the queue |
| **Printer** | Per line: saw 210 Hz with 48 Hz tremble, bandpass 1900 Q 2, 55 ms, gain .05. Paper feed: noise 25 ms, bandpass 900, .04 | +/-4% | Each receipt line |
| **Refused** | Two triangle notes, 294 then 220 Hz, 90 ms each, 60 ms gap, gain .10, lowpass 1500 | None | Refused, not confirmed |
| **Room hum** | Sines 60 and 120 Hz, gains .006 and .003, lowpass 400. Fades out after 8 quiet seconds | Slow 10% drift | Machine on |

**Rules**
1. No sound before a tap, click or key press. Then call `resume()` once. Never play late sounds from before that moment.
2. Level 0 to 7, curve `(level/7)^1.6`, start at 3. Remember it. On phones start muted.
3. One mute button, always visible. M mutes only when the cursor is not in a field.
4. Never more than 8 sounds at once. Drop the oldest key click first.
5. Hidden tab: suspend all sound.
6. No sound is the only sign of anything.
7. Target peak -6 dBFS or lower at full level. Check with an offline render.

## B9. Twelve components

| Component | States |
|---|---|
| 1. **Phone form** | Empty, example filled, editing, field problem, sending, locked while typing, done |
| 2. **Field** | Rest, focus, problem, **being typed now**, typed and matched, changed by the old program |
| 3. **Save button** | Ready, pressed, sending, waiting (shows place in line), typing, saved, try again |
| 4. **Status line** | The table below |
| 5. **Old screen** | Off, starting, live, typing, checking, frozen (dimmed, with its age), needs a person |
| 6. **Order spike** | 0, 1 to 4, 5 or more, one leaving |
| 7. **Receipt** | Empty, printing, printed, not confirmed (no ticks), open large |
| 8. **Power strip** | On, "Cut the power?", stopping, off, coming back, busy |
| 9. **History drawer** | Closed, loading, list, empty, failed, download |
| 10. **Room bar** | Desk menu, light, sound level, muted, plain screen |
| 11. **Live strip (phone)** | Following, folded, full screen, paused |
| 12. **Start notice** | Starting, server machine ready, **running in your browser** (says so), cannot start |

**Status words.** Large, with an icon, spoken politely to screen readers.

| State | Words | Becomes true only when |
|---|---|---|
| Waiting | "Waiting. 2 ahead of you." | The job is in the queue |
| Typing | "Typing: Phone" | A `box` event with phase `started` for this job. The tick comes only with `matched` |
| Checking | "Checking the file" | The old program's save key was pressed and the machine told the database |
| Saved | "Saved", and under it the words for its kind with that receipt's own counts, such as "Found in the shop's file. 1 new row. 22 old rows the same." | The database function `publish` has set it |
| Someone changed this | "Someone changed this." Buttons: "Keep mine", "Keep theirs" | The record is not the one the phone saw |
| Could not tell | "Could not tell. Please look at the screen." | A strange screen, or a read-back that does not match |
| Set aside | "Set aside. The next entry goes on." | It failed twice |
| Undone | "This entry was undone." | The undo or restore is in the book |
| Refused | "The old program said no", then its own message | The program rejected it |
| Not allowed | "This is not your shop's computer." | The access rule refused |
| Power cut | "Power is off. Checking your entry." | The machine stopped and the job is still stored |
| Needs a person | "Unexpected screen. Someone needs to look." | The screen is not one we know |

Changed Dec 30: "Found in the shop's file" is the line under Saved, never a step before it. Our own model showed records can be lost when good news is shown too early (from our notes). After a stop, the phone asks for the present state. If the entry was not saved yet, it goes back to Waiting and is typed again from clean files.

## B10. Load order and size limits

1. **First:** HTML, CSS, form code, one font, one still picture of the room. **The form works here.**
2. **Next:** connection to the machine, bitmap font, live picture.
3. **When idle, wide screens only:** three.js, then the room model. Swap under the still.
4. **On first tap:** sound code. No audio files at all.
5. **Only if needed:** the browser copy of the program (js-dos).

| Limit (my targets, gzipped where it applies) | |
|---|---|
| Step 1 script | 90 KB |
| Step 1 CSS / font / still | 15 KB / 30 KB / 140 KB (AVIF), 60 KB on phones |
| three.js as used | 170 KB. The full r188 build is 198,096 bytes gzipped (MEASURED) |
| Room code | 25 KB |
| Room model with textures | 1.2 MB |
| Sound code | 8 KB |
| Form usable, mid-range phone on 4G | 1.5 s |
| Biggest picture painted | 2.0 s |
| Layout shift | Under .02 |
| Response to a tap | Under 100 ms |
| 3D draw calls / triangles | 60 / 80,000 |
| Frame rate | 60 in moves. **0 at rest: draw only on change** |

js-dos and its engine: measure and write the number down. I have not measured its download. Never load it on phones unless the visitor taps "Start practice", with its size shown.

## B11. Libraries

Versions and licences were read from the npm registry on 2026-12-30.

| Package | Version | Licence | Use |
|---|---|---|---|
| react | 19.3.1 | MIT | Interface |
| vite | 8.4.6 | MIT | Build. Fits "static Vite" in the tech file |
| three | 0.188.0 | MIT | Room |
| @types/three | 0.188.0 | MIT | Types |
| zod | 4.6.7 | MIT | Form and message checks |
| @fontsource-variable/instrument-sans | 6.0.1 | OFL-1.1 | Font |
| js-dos | 8.5.4 | **GPL-2.0** | Browser copy |
| meshoptimizer | 1.3.0 | MIT | Unpack the model |
| @gltf-transform/cli | 4.5.1 | MIT | Shrink the model (build only) |
| @playwright/test | 1.66.1 | Apache-2.0 | Tests |
| @axe-core/playwright | 4.14.1 | MPL-2.0 | Accessibility tests |
| @aws-amplifygen3/backend-client-js | set after the first AWS test | check then | Sign-in and data |

- **Skip:** @react-three/fiber (9.8.2) and drei (10.7.9), because one still scene does not need them. Skip motion (15.0.4) and gsap (3.15.1, its own licence, not MIT): the browser's own animation is enough. Skip howler, because there are no files.
- **js-dos is GPL-2.0.** Load it as a separate, unchanged file, ship its licence and a source link, and pin the version. Get a proper answer before the repo's licence is chosen. This is not legal advice.
- SCCV is GPL-3.0 (from our notes). Check rights to the other two old programs before showing them.

## B12. Blender or code

Blender is installed on this Mac. I did not check its version.

| Make in Blender | Make in code |
|---|---|
| Computer body, glass and keyboard: 12,000 triangles | The live picture |
| Desk, wall and window: 3,000 | The phone (HTML and CSS) |
| Dot printer: 6,000 | Receipt paper and its text |
| Spike and slips: 2,000 | Number of slips |
| Drawer and disks: 5,000 | Drawer slide |
| Lamp and chain: 4,000 | Chain swing, light on and off |
| Power strip: 2,000 | Strip light |
| Bell, clock case, sticky notes: 4,000 | Clock hands, note falling |

- **Bake the light.** Render two light maps, lamp on and lamp off, and blend them in code. This beats live shadows on slow laptops and looks better.
- Two 2048 maps for the light, one 2048 for colour, KTX2 packed. Draw labels and notes ourselves.
- **Shape rules:** use a separate monitor on top of a flat desktop box, as a 1990s shop PC would have. No real maker's name or logo.
- Render the still from the same camera, so the swap in step 3 cannot be seen.
- Use AI 3D generators for nothing on screen. The shapes are simple, and clean edges matter here.

## B13. Twelve checks

1. **Sharp:** at pixel ratios 1, 1.5, 2 and 3, the pixels equal the Spleen size chosen for that ratio (12x24 doubled at 3), 8 CSS px per letter, 0 mixed pixels (effects off).
2. **Readable:** letters are at least 8 CSS px wide in all three layouts. Five people read one row aloud with no mistakes.
3. **Real:** each letter on the old screen matches a recorded machine frame. Pull the connection: new letters stop at once, the last picture dims and shows its age, and the accepted job still finishes on the machine. After reconnecting, screen, job state and file agree.
4. **Honest:** with the file check forced to fail, "Saved" and the ding never appear. Run 20 times.
5. **Fast:** the form accepts typing within 1.5 s on a throttled phone, with 3D blocked.
6. **Smooth:** 95% of frames under 17 ms in both camera moves on a normal laptop with built-in graphics.
7. **Quiet at rest:** 0 room frames drawn in 10 idle seconds.
8. **No ripples:** screenshots at 90%, 100%, 110% and 125% browser zoom show no line patterns.
9. **Keyboard only:** fill, save, cut the power, open history and read the receipt with no mouse. Focus always visible.
10. **Reduced motion:** two room screenshots 3 s apart are identical when no job is running.
11. **Access test:** axe reports 0 serious problems in every state, and VoiceOver speaks each state once.
12. **Side by side:** 5 people see our screenshots beside a well-made reference page, without names. At least 4 say ours is as well made, and 4 can say what ours is for.

First prove that each automatic check can fail, by breaking the thing it guards.

## B14. Choices a builder would have to guess

| Question | Answer |
|---|---|
| 3D or a still? | 3D on wide screens, still on phones. Build the still version first and make it complete |
| CSS3DRenderer? | No. A flat canvas at rest and a texture in moves |
| Monitor angle? | Straight on. Turn the keyboard and props for depth |
| Correct old 4:3 stretch? | No. Square pixels stay sharp. Use black border |
| Which program? | One with cleared rights. SCCV is the only one with a known licence, but it is in Portuguese. Label it "Portuguese dealership program, version 1.0" and add English on the phone only |
| Say "1994" on screen? | Only if the program's own date is proved |
| Brand on the computer? | None, or our product name |
| Which shop? | The one the program was made for. SCCV is for a car dealership, so use keys and a parts tag, not a bakery |
| Example data? | Clearly marked "Example". Never shown as a real customer |
| Can visitors use the old keyboard? | Not in the main path. Add "Take the keyboard" in close up, and pause the queue while they hold it |
| Two visitors at once? | One machine each if there is room. Our account limit is 8 GB, about 16 small machines (from our notes). After that a guest gets the browser copy, and the page says so. A real shop waits in line and never gets the browser copy |
| Is the power cut real? | Yes, it stops that visitor's machine. If only the browser copy runs, it stops that copy. Never an animation alone |
| When can power be cut? | The strip cuts now, after one question: "Cut the power?" The drawer can arm it for one of three moments. The power-cut sound plays only when the stop is confirmed |
| Move the camera on Save? | No. Both screens stay still |
| Day or night at start? | Lamp on, late afternoon. Ignore the visitor's clock |
| Sound at start? | On after the first tap on desktop, level 3. Muted on phones |
| Typing speed? | As fast as the program accepts. If under 1 s in total, slow it to about 18 letters a second and offer "Full speed". Say that it is slowed |
| Smooth or stepped motion? | Smooth for modern things, stepped only for the old screen and printer |
| Phone dark mode? | No. One light look, to contrast with the room |
| Shortcuts? | Esc, M, Z, T, N as in point 9 above. None while a form is in use |
| Words on the first screen? | Title of 6 words or fewer, field labels, Save. Proof numbers go on the receipt and an evidence page |
| No WebGL, or a slow laptop? | Keep the still. After 45 slow frames, drop detail to 1, then go back to the still |
| What if the picture stops? | After 2 s with no signal, dim it and show its age. Never keep an old picture looking live |

**Build order:** still room and form, then live flat picture, then states, then sound, then 3D. Stop after any step and it is still a finished page.
