# Build tasks in detail

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

Tests named in `code font` are the real test names. Task numbers match `PLAN.md`.

## Rules for every task

- Commits: no AI co-author lines, named paths only, subject 100 characters or fewer, push after each commit. Pull requests need green CI on `main` rules.
- AWS: `AWS_PROFILE=erasure-admin AWS_PAGER="" AWS_AMPLIFY_TELEMETRY=0`, us-east-1. Node 24. Static Vite. Automatic promotion stays on, so work lands on a preview first and only the `release` branch reaches the live address. No "full" connector mode. The machine never gets `amplifygen3:Connect`: it calls only the machine functions listed under "The database", through the public Data API, with a one-shop secret. It never polls.
- Each program's manifest has three lists. **Fixed files** (the .EXE and what came with it) never change; hash them before and after every run. **Book files** (data, indexes, counters, named settings) may change, and only as the map allows. **Book folders** (`bookFolders`) are the folders that the program makes by itself, one level deep: the machine will carry those and refuse every other one. Today its reader still refuses every folder. The hash of the original download is kept apart from the hash of the clean starting book. Programs run only inside an emulator with no internet, in a process that cannot read the machine's secrets.
- Sample records are invented and marked "sample". The phone form offers an invented name. If a visitor types their own, the page says our server copy is deleted within 24 hours of the shop's creation. Practice copies and downloads stay on the visitor's own device, with a clear button.
- The phone may say Saved only from state `saved`, and only the database function `publish` sets it. The practice copy has its own words, "Saved in this browser", and never plain Saved. On a shop's own old PC the apps say "Read back on the screen", never Saved.
- AI is never on the save path. Every demo works with the model key empty.
- Product screens: one line of help at most. Engineering counts and ids live on `/proof`. A count may show on a screen only when it explains the person's own work: place in line, jobs still on the phone, boxes that match, the line under Saved.
- "1994" is said only of a program whose own files show that year. SCCV is the 1994 program. The others go by their own proven year, or by name.
- A form map that a person corrected says so on the screen that uses it: "map checked by hand, N fixes".
- Every number shown has a file behind it. A price from another company also shows its source and the day we read it. Hyphen only, straight quotes.

## Eight things that will bite us

1. **A name with an accent, an apostrophe or 60 letters:** accents the program can store are kept; before saving, the phone shows the exact letters that would be lost. Never a silent cut. (Task 9)
2. **The same details sent twice on purpose:** two rows. The same tap retried: one row. The same number with different contents: refused. (Task 5)
3. **Phone loses signal after Save:** it shows "Waiting", survives a reload, and ends in one row. (Task 12)
4. **The desk changed the record while the phone was open:** the phone asks which to keep. (Task 17)
5. **One entry that crashes the program each time:** set aside after two tries, and the next one goes in. A broken machine is not a bad entry and is counted apart. (Tasks 5, 13)
6. **A letter the old program cannot store, or a letter table we guessed wrong:** the phone shows it before Save. An unproven table allows plain English letters only. (Tasks 9, W1)
7. **The old program makes everything capitals:** the phone shows the capitals first, so "Maria" is not called a mismatch with "MARIA". (Task 9)
8. **A phone that slept through a restore:** it asks for the present state before it shows Saved again. (Tasks 5, 11)

### Task 1: Repo, skill, contract, CI
**Files:** repo root, `packages/contract/`, `.github/workflows/ci.yml`, `docs/skill-proof.md`, `LICENSE`
- [ ] Install the Agent Toolkit and the Amplify skill first. Save output, list and hash.
- [ ] Contract as above. Tests (vitest) `asked_not_equal_found_is_rejected`, and "a saved answer without a receipt" in `packages/contract/recorded/odd.json`.
- [ ] CI jobs: `web` (tsc, eslint, vitest), `rust` (fmt, clippy, cargo test), `wasm`, `sql` (pgTAP on Postgres 17), `spec`, `e2e` (Playwright), `guards`. Guards: AI co-author lines, claim phrases, secrets, changed program hash, missing licence file, leftover notes (`TODO`, `TBD`, `FILL`, "coming soon", placeholder) as whole words in published text, with a short list of allowed examples. Prove each red once.
- [ ] **Before the first deploy:** a project role that cannot touch the other projects, the $15 alarm, the $25 cap, the guest limit and the guest switch, each shown to refuse once. Task 8a uses them; Task 8b tests them under load. The first commit already ignores private research, eligibility notes and local folders; check that before the first push. Save proof of the free Amplify plan in `docs/proof/plan/` with the date.
- [ ] Deploy preview A and check its commit id on the page. Deploy preview B with a different visible id. Go back to A, check A, put B back, check B. Later, once with a database that fits both, and a real save after going back. Write the exact commands in `docs/rollback.md`.
- [ ] `LICENSE` (MIT) is in the first commit. If a deploy fails at once with INTERNAL_SERVICE_ERROR, look first for a very repetitive file: another builder reported that a CSS file like that did it.

### Task 2: One-hour tests
**Files:** `docs/spikes/NN.md`, throwaway code in `spikes/`. **Needs:** 1.
- [ ] Spending limits from Task 1 are on before any paid call. 2a, 2d, 2f and 2h need no web project and start first.
- [ ] **2a Keys.** DOSBox Staging in Docker with Xvfb and its web server on. Check screen mode at `0x40:0x49`, columns at `0x40:0x4A`, rows at `0x40:0x84` (the byte holds rows minus 1: 24, 42 or 49; any other size stops with a clear message), active page at `0x40:0x62`, that page's cursor at `0x40:(0x50 + 2 x page)`, page start at `0x40:0x4E`, text at `0xB800` plus that start (`0xB000` in black-and-white mode). Test a second page and an unknown mode, which must stop with a clear message. Write keys into the keyboard ring with its head and tail (`0x40:0x1A`, `0x1C`) and read its limits from `0x40:0x80` and `0x82`. Work out the size from those limits; one place always stays empty. Never write over a key that waits. Add only at the tail, with the emulator's own compare-and-swap (`If-Match`; a 412 answer means read again). Find out if one call can write the key and the tail together; if not, write the key first, then the tail. Never more than 14 keys waiting, or fewer if the ring is smaller. **Pass:** text right on three programs, 50 paced keys and 0 lost. **If not:** xdotool, same mark.
  - Tests: `two_keys_in_one_tick`, `full_ring_refuses`, `caps_lock_on_all_26_letters`, `accent_byte_typed_through_ring`, `byte_e0_and_f0_reach_the_box` (needed before any 850, 852 or 866 program), and then every letter each program claims.
  - Try letters three ways on every program: real scan code, scan code 0, and the space bar's code as in our letter test script. A "/" in a name must not open a menu. The way that works goes in that program's manifest.
  - Try `file_locking` on and off on all four programs. It is off for plain DOS programs by default, and turning it on also tells programs that SHARE is there. Keep what each needs.
  - Set letters with `keyboard_layout = us 860` (or the program's own table) and pin the `machine` setting, because the video card setting changed which letters we saw in our own tests. Look at "Descrição" on the screen.
  - Measure how much processor one idle program eats. If it is high, slow it while it only waits for keys.
- [ ] **2b AWS machine.** One deployed test for each thing we rely on: socket, one-port key, hooks, memory size, sleep, wake, forced stop, age limit, clock. Start one machine on day one and let it reach its real age limit. Also test how a new job wakes a machine when no page is open, and how many machine losses are normal. **Pass:** wake under 3 s in 19 of 20, same screen, same box and next key still works, right date. **If not:** Fargate, one task per shop, guests take turns on a clean copy, no sleep, about $12.70 a month each (ESTIMATE). Both ways sit behind one interface (start, ready, connect, stop, recover, clean up) with the same tests. If Fargate wins, the places table, cost page, deploy steps, film words and the daily check change in the same pull request.
- [ ] **2c Plug, small.** Local script with DOSBox, a local folder as S3 and Postgres in Docker. Kill at each of 11 points: after load, after claim, while typing, after the save key, after leaving the screen, after the frozen copy, while reopening, after the S3 upload, after the checker, after `publish`, after the reply. 10 times each. **Pass:** 0 lost, 0 doubled. **If not:** stop, fix the rules, rerun 2f.
- [ ] **2d A program it never saw.** First write down, with hashes: the evaluation programs, the forms each should give, the start-up keys allowed, the script's own hash and the scoring rule. The sealed program stays sealed until then. Run `learn4.py` untouched and keep that first result forever. Then add the pick-from-a-list rule and rerun all four. **Pass:** one record saved, start-up keys only.
- [ ] **2e Access.** With a first version of the tables and functions (Task 5 finishes them): two users, two shops, one guest, through the deployed Data API: every table and function for every role. Also: a guest with sign-in switched off makes a shop, sends a job and reads its receipt. Uses its own spike schema, not `migrations/`. **Pass:** each refusal happens and the guest works. **If a rule fails:** that function stops being public, goes through the Gatekeeper, and is also refused in the database. Then the whole table of roles runs again.
- [ ] **2f TLA+.** Write the rules of our first toy model, designs A to E, plus a half-written file, a lost reply and a job left active. State the limits of the model. **Pass:** A, B and C fail with a trace, E passes. Say it as "the model shows these three ways to lose a sale", never as a full proof. **If not:** the design changes before Task 5.
- [ ] **2h Printing (new, and it decides the printed bill).** From the emulator's code: DOSBox Staging 0.83.1 throws away what a program prints to LPT1 and reports success, answers "timeout" to the BIOS print call, and stops with an error on DOS print call 05. For each of our four programs, find how it prints and what happens. Then try, in this order:
  1. The program's own file. Alankar already prints its bill to `TEMP.PRN` and keeps it in its own table (`BillImg`). The cash register program has a printer port called FILE, set in POSCONFG.EXE.
  2. A small helper of our own in x86 assembly that answers print calls 0, 1 and 2 with "ready", catches DOS call 05, and keeps the bytes where our driver can read them.
  3. A small patch to the emulator, published under its GPL. Not DOSBox-X for this: it prints, but our key and screen method uses Staging's own web server.
  - Learn each program's question after a save. Camera3 asks for the printer after the record is stored, and Esc skips it. SCCV reports loop until Esc when no printer answers.
  - Results are kept per program. The undo test needs SCCV's own parts order caught once, not another program's bill.
  - **Pass:** one real bill's text in a file, from a normal print, and `print_after_save_does_not_crash`. **If all three fail:** the printed bill is cut, and the phone offers a page called "Record", never "the printed bill".
- [ ] **2g One checker, two places.** **Pass:** same answer native and in the browser on every saved file. **If not:** a TypeScript checker that passes the same whole set of good and bad files, and every "same code" line is corrected. 2g must have its answer before the first live save.
- [ ] **Gate A:** 2a, 2b, 2c, 2e, 2f and 2g pass or their fallback does. 2h has an answer, yes or no. 2d has until Jan 3. If both AWS routes fail, or 2d still fails, we stop and Stephen and Deem decide together.

## Stage B: the core loop (latest by Wed Jan 6)

### Task 3: Screen reader and file reader
**Files:** `crates/text/`, `crates/screen/`, `crates/book/`, `crates/dbf/`, `crates/fixed/`. **Needs:** 1.
**Produces:** `Screen::from_vram(cells: &[u8], rows: Rows, table: &Table) -> Result<Screen, ScreenError>`, `Screen::boxes(&self) -> Vec<BoxAt>`, and one book interface that `dbf` and `fixed` both follow: `trait Book { fn read(source: &BookSource) -> Result<Folder, FileError>; }`, `compare(before: &Folder, after: &Folder, allowed: &SideChanges) -> Diff`. The manifest picks the reader. The runner, the browser and the checker Lambda use the same code, and each program has a test that all three agree.
- [ ] Tests: `reads_portuguese_letters`, `finds_12_customer_boxes`, `one_row_added_old_same`, `deleted_row_is_not_a_row`, `memo_and_index_changes_listed`, `cut_short_file_is_an_error`, `unknown_letter_is_an_error`, `reads_43_and_50_lines`, `odd_size_is_refused`, `unknown_number_type_is_refused` (type three known amounts, read them back), `raw_table_and_program_agree` (each map names a way that program can open the new row, by number or name; the row it opens and the row in the table must be the same).

### Task 4: Prepare the programs
**Files:** `programs/sccv/`, `programs/alankar/`, `programs/camera3/`, `programs/dhpos/`. **Needs:** 1. Rights, file lists and clean books start on day one; the maps need 3.
- [ ] the DH cash register (English, still used by shops): stock item at the shelf, goods received, price check. A stock item was already saved by hand-written keys. Its table is fixed-size, so `crates/fixed` reads it. Test `one_item_added_other_bytes_same`. It tracks stock. Taking an item is an edit of that stock row, so the seen hash covers it (tested in Task 11). The program goes in the public repo only if its maker says yes to that; if not, our setup page links to the maker's site.
**Produces:** `FormMap { form_id, version, start_keys, path_keys, boxes: Vec<BoxRule>, end_keys, leave_keys, after_save_answers, expect_title, screen_print, file, key_column, side_changes, text: TextRule, danger_keys }` as JSON. `screen_print` is a hash of the fixed words on the screen, with boxes and clocks masked out.
- [ ] Remove every original person using the old program itself or a clean empty file, then add 22 invented records by typing them in. Keep two hashes: the untouched program and the clean starting files. Test `no_original_name_remains` greps the raw bytes, deleted rows included.
- [ ] What the code of our programs says, to test early: SCCV turns names into capitals and has no search by name, so its accent search test runs on Camera3. SCCV and Camera3 write day first and set no rule for two-digit years, so 27 may become 1927; expect the date test to fail there. Test both sides of the year where the century flips. Letters: see W1. Until a program's letters are proven, its form takes only the plain letters and digits that passed the key, screen and file test.
- [ ] Each manifest sets the DOS country number; some programs refuse to start without the right one. `emulator/start.sh` takes a manifest's settings only from a short list and refuses any other one. Write the keyboard and its letter table with a colon: the manifest's `po 860` goes in as `keyboard_layout=po:860`, and `dosCountry` as `country=55`. Without the letter table the accents are wrong.
- [ ] Dates: each program saves a 2027 date and shows it right when reopened (`date_2027_reopens_same`). If a program cannot, its form has no date box and `/proof` says why.
- [ ] Licence text, source link and file list for each program and emulator. Check what GPL-3.0 and GPL-2.0 ask of us when we share the files. For each one write down five answers: may we share it, host it, send it to a browser, show it in a film, and what credit it needs.
- [ ] Maps for the main path made by the Python finder we already have (`learn4.py`, `find7.py`), then corrected by hand. Keep three things apart: the raw found map, the corrected map, and each correction. The Rust finder of Task 14 never reads the corrected map; one live save also runs on its untouched map, if that map passes; its own map is compared with it box by box. Publish the number of corrections.

### Task 5: Tables, rules and the line
**Files:** `migrations/`, `tests/sql/`. **Needs:** 2e, 2f.
- [ ] Everything in "The database". Each migration has a tested down file. CI refuses an edited, doubled or out-of-order migration. Before any SQL, lane 2 writes six small tables in `docs/design/`: job states (who may move a job, from where), permissions, events, machine states, restore effects, and places (cloud, practice, old PC).
- [ ] Tests: `other_shop_sees_nothing`, `same_id_same_body_is_one_job`, `same_id_other_body_refused`, `two_claims_one_winner`, `order_is_kept`, `new_fence_takes_over_old_job`, `old_fence_cannot_publish`, `head_and_saved_move_together`, `wrong_parent_refused`, `same_publish_twice_one_revision`, `publish_retry_after_restore_gives_present_state`, `checking_needs_a_held_job`, `publish_needs_checking`, `checking_job_blocks_second_claim`, `keep_mine_with_old_hash_asks_again`, `restore_then_old_parent_refused`, `visitor_cannot_register_a_machine`, `third_try_is_set_aside`, `visitor_cannot_write_tables`, `older_look_alike_row_refused`, `edit_may_change_only_the_asked_row`, `restore_marks_later_jobs_undone`, `retry_after_restore_does_not_type`, `desk_change_without_keyboard_refused`, `undo_of_an_edit_refused`, `undo_with_later_edit_refused`, `restore_before_undo_makes_job_saved_again`, `lost_restore_reply_does_not_remove_a_new_sale`, `restore_rebuilds_search_and_private`, `both_keys_equal_but_old_row_refused`, `restore_preserves_waiting_jobs`, `queued_restore_refuses_newer_head`, `two_edits_same_hash_second_is_conflict`, `desk_change_after_the_question_asks_again`, `right_receipt_wrong_file_refused`, `read_head_after_lost_reply`, `stale_place_refused`, `many_wait_one_is_active`, `third_claim_types_nothing_and_next_job_saves`, `give_up_cannot_set_saved`, `date_written_by_the_program_is_allowed`, `unlisted_column_change_refused`, `guest_shop_opens_without_a_session`, `check_from_older_attempt_refused`, `machine_rows_are_ignored_checker_rows_win`, `machine_cannot_set_aside`, `machine_loss_is_not_a_bad_entry`, `refused_job_is_never_retyped`, `restore_sends_state_events`, `undo_with_moved_head_is_conflict`, `undo_without_seen_preview_refused`, `changed_and_changed_back_is_conflict`, `deleted_and_remade_is_conflict`, `expired_lease_publishes_nothing`, `desk_job_of_gone_person_is_dropped`, `takeover_finishes_a_good_check`, `not_yours_and_not_there_look_the_same`, `two_shops_same_rev_number`, `wake_is_written_with_the_job`, `check_that_failed_cannot_publish`, `practice_and_old_pc_jobs_refused`, `two_saves_of_one_draft_one_job`, `runner_restart_takes_its_job_back`, `ready_machine_is_told_to_look`, `undone_add_stays_undone_after_restore`, `paused_line_claims_nothing`, `expired_lease_frees_the_line`, `two_records_in_one_copy`.

### Task 6: The driver
**Files:** `crates/driver/`. **Needs:** 1 and recorded screens to start; 3 and the first map to finish.
**Produces:** `step(&FormMap, &Job, &Screen, Phase) -> (Action, Phase)`, `Action = Key(Key) | Wait | StartChecking | CheckFiles | Reopen | ScreenVerified(ScreenEvidence) | Conflict(String) | Refuse(String) | Unsure(String) | NeedsPerson(String)`. The driver only reports what it saw. The runner publishes. The driver cannot call a cloud job Saved.
- [ ] Tests on recorded screens: `wrong_box_stops_before_typing`, `readback_mismatch_never_saves`, `yes_no_question_answered`, `picks_from_a_list`, `leaves_screen_before_file_check`, `reopens_and_compares`, `old_refusal_is_quoted`, `strange_screen_is_unsure`, `moved_words_stop_before_typing` (whole-screen print), `screen_must_be_still_before_a_key`, `danger_key_is_never_pressed` (a key the screen calls delete, post, close day or purge), `printer_question_is_answered_no`, `letters_not_proven_is_refused`, `slash_in_a_name_is_a_letter`.

### Task 7: The machine
**Files:** `crates/runner/`, `machine/`. **Needs:** 2a, 2b, 5, 6.
- [ ] Start: load the head copy, start the emulator in its own locked-down process, connect. On a `look`, on wake and after each job, claim until the line is empty. Every accepted job writes a wake request in the same step. The phone then calls `POST /wake` and repeats it until answered, so the normal path is at once. If the phone is gone too, once an hour a small scheduled Lambda (`functions/sweep`) asks the database for shops with open wakes, waiting jobs **or a job left active by a dead machine**, and starts or wakes a machine for each through the same reservation, then sends `look` even if the machine was already ready. A machine also claims when it starts. A wake is done when its job is taken or ends; the sweep closes old ones and starts no machine for an empty line. It writes how many it saved, how many still wait and why. It writes down its last good run. Publish the normal wait and the recovery wait as two numbers. Hourly, not every few minutes, so the free database can sleep in between; measure what it uses in the first week. Tests: `job_sent_without_any_door_call`, `door_wait_then_phone_gone`.
- [ ] The machine's clock is the shop's: set the emulator's time zone from `shops.time_zone` before it starts, again on `/resume`, and check it before each job, because a machine can run across midnight or a clock change. Keep each job's own date and time for a later replay. Test `shop_clock_is_shop_time` with a job at 23:30 in Sao Paulo and one in Phoenix.
- [ ] The emulator's web server has no password. Test `other_process_cannot_reach_emulator_api`.
- [ ] Save: drive, press save, `start_checking`, leave the screen, **freeze a copy of the files**, compare that frozen copy with the book, open a throwaway duplicate of it in the old program and read the record back, store the frozen bytes at `shops/<shop_id>/<sha>`, call the checker, `publish`, then tell the phone. What was checked is exactly what is stored. If the answer is lost, `read_head` first, then ask again with the same hash.
- [ ] After any job that did not end Saved, first keep the frozen files and evidence of an `unsure` one for its later check, then throw the working files away, load the head copy again and restart the program. Nothing half-typed can ride along with the next sale.
- [ ] Hooks never publish files. `/resume` fixes the clock. At 7 hours, with an empty line **and nobody at the keyboard**, hand over to a new machine. A line that is never empty must not block this: at 7 h 30 the machine takes no new job, finishes the one it has, and the next machine goes on in the same order. The person at the desk gets a warning then. At 7 h 50 it first stops taking keys and new jobs, then keeps the unfinished desk files as a side copy with a known name, marks the desk job `unsure`, frees the keyboard and asks for a new machine. On every wake it checks its real age before it takes one key. Tests: `late_typing_after_cutoff_is_refused`, `asleep_across_the_cutoff`.
- [ ] Tests on AWS: `one_job_crash_no_phone_is_finished_by_the_sweep`, `forced_age_limit_keeps_desk_work`, `one_customer_live` (N to N+1, program hash same; a second process downloads the stored file and compares it itself, so a wrong receipt fails), `swap_at_age_limit_loses_nothing` (limit set to 5 minutes), `emulator_cannot_reach_internet_or_secret`, `missed_change_asks_for_full_screen`, `no_emulator_left_after_50_cut_jobs`, `reply_lost_after_publish_makes_one_row`. If only the runner restarts while a person is at the keyboard, it joins the same running program again and keeps their screen.

### Task 8a: Checker, reservations and Gatekeeper (beside Tasks 5 and 7)
**Files:** `functions/checker/index.ts`, `functions/gatekeeper/index.ts`, `functions/sweep/index.ts`, `functions/template.yaml`. **Needs:** 1, 2b. The checker starts from two saved files.
- [ ] The checker, as in "The database". Only it can write `checks`. It can read S3 and write nothing there. Measure the time it adds to a save. First test: a real stored book with the wrong customer in it is refused.
- [ ] The Gatekeeper checks the visitor with `may_open`, reserves, starts if told, and returns `Door`, `DoorStarting`, `DoorWait` or `DoorBusy`. Tests: `two_callers_one_machine`, `caller_before_ready_gets_starting`, `failed_reservation_can_be_retaken`.
- [ ] `POST /wake`, `POST /cut` and the hourly sweep. The Gatekeeper reports stop asked, stopped and started again, because a dead machine cannot speak for itself. Test `lost_signal_is_not_a_power_cut`.
- [ ] Tasks 7 and 8a pass their live tests together.

### Task 8b: Limits, cleaning, full house
**Files:** `functions/gatekeeper/`, `functions/cleaner/index.ts`. **Needs:** 7, 8a.
- [ ] A guest machine has 10 minutes from the moment it is ready. The page may renew its key inside those 10 minutes. It stops taking jobs early enough to finish what it has. At the end it finishes accepted work, stops, and keeps the book until its delete time. A new 10 minutes passes the limits again. Staff keys last 30 minutes and renew.
- [ ] Limits: places from the table above, one guest session per browser with one machine at a time (each old program opened in it has its own book, head and line; changing the disk never moves a job), and 30 an hour from one address as a second signal, so an office or a campus is not locked out. Opening the same shop again does not count as a new shop, but every new machine time passes the money and place limits. One switch turns guest machines off.
- [ ] `ten_visitors_one_address`: ten clean browsers on one network, guest places almost full, database asleep, sign-in blocked for one. Each gets its own cloud shop or a clearly labelled practice copy.
- [ ] A real shop at full capacity gets `DoorWait`, never practice. Test `full_house_real_shop_waits_and_saves_later`.
- [ ] Cleaner: guest rows, every version of every S3 copy under that guest's own folder, temporary files, and logs with guest text gone within 24 hours of the shop's creation. Before it deletes, it raises the fence and stops the machine, so nothing can write the files again; test with one waiting and one active job. Test `same_bytes_two_shops_cleaning_one_keeps_the_other`. The test plants one in each place and finds nothing after. The page promises only what this test shows.
- [ ] Tests: 401, 403, 429, 503; `two_guests_two_shops`; `reload_keeps_shop_and_machine`; `key_cannot_open_9000`; `switch_off_gives_practice`; `invite_works_once`; `lambda_calls_at_the_limit`.

### Task 9: The phone form
**Files:** `apps/web/src/phone/`. **Needs:** 1 (recorded events are enough to start).
- [ ] The phone makes the job number at the first tap on Save, and every retry of that tap keeps it. Every new action gets a new number: "Add another", "Keep mine", undo and restore.
- [ ] Main form has 4 boxes, the rest under "More". "Use example" fills an invented person.
- [ ] Words, one list for every file, one per state of the contract: Waiting (with place in line), 1994 is typing... (each program's own year; its name if the year is not proven), Checking the file, Saved, The old program said no, Someone changed this, Could not tell, Set aside, Undone. Before the database has the entry, it says "Waiting on this phone". After a power cut it says "Power is off. Checking your entry.", asks for the present state, and shows that. It never replaces a newer state with an older one.
- [ ] One line under Saved, by kind and with the real counts of that receipt: add "Found in the shop's file. 1 new row, 22 old rows the same."; edit "Record updated."; desk "Desk changes saved."; undo "Entry undone."; restore "Copy restored." Never a fixed 22.
- [ ] Before Save: check length and letters against the box and its letter table. Show capitals if the old box makes capitals. Name each letter that cannot fit and let the person choose what replaces it. Show dates with the month as a word: 3 Feb 2027.
- [ ] Two separate facts, never mixed: "Your phone is offline" and "The old program is still typing". With jobs on the phone: "3 waiting on this phone. If the phone is lost, they are lost."
- [ ] The old program's own message shows as a banner in its own words and language. Saved stays ours alone, so a visitor can see "the program said yes" and "the file proves yes" as two things.
- [ ] A failed check says which box and why in one sentence: "The phone number lost a digit." Then asked and found. "Could not tell" shows the old screen and two buttons: "It is there", "It is not there". Both only note what the person saw and start a new read-only check of that try's kept files and of today's book. If nothing was kept, the phone says so. Neither turns the job into Saved. A new try is offered after that check.
- [ ] Clean labels by rule: no dot leaders, the words left of or above a box name it, words after it become the hint. Each box opens the right phone keyboard and Next goes to the next box.
- [ ] Paste one message ("Maria Silva, 404 555 0100, 12 Oak St") and fixed rules fill the boxes, yellow when unsure, red when missing. No AI. The person still taps Save.
- [ ] The old program's own refusal is shown word for word with a short English line under it.
- [ ] All states of `docs/look/BRIEF.md` B9. "Found in the shop's file" never appears before Saved. The old program's refusal ends with the one change that would make it save, when we know it.
- [ ] Show each value the way the old program will write it. In our test it put a US phone number into its Brazilian pattern as (4045)550-100. Same digits, odd look, so the person must see it before Save.
- [ ] After Saved, for an add or an edit, three small cards from `asked`, `screenReadback` and `found`: **Phone sent / Old screen shows / File holds**, with one line such as "4 of 4 boxes match". A box that lost letters is marked.
- [ ] The machine is woken when the page is in view, and again right after each accepted job; the same job never wakes it twice. Plain next step on screen for: machine starting, database asleep, no signal, wrong file, old program said no.
- [ ] Tests: each state from recorded events; too long, accent kept, accent lost, empty, minus, wrong date, `database_asleep_says_waking`, `capitals_shown_before_save`, `letter_that_cannot_fit_is_shown`, `old_refusal_stays_in_its_language`, `late_success_after_restore_is_not_shown_as_saved`, `saved_is_in_view_after_the_tap` (390 x 844, no scrolling), `every_printed_example_works` (each example word or number on the page, by tap and by keyboard only).

### Task 10: Desk page, flat and finished
**Files:** `apps/web/src/desk/`. **Needs:** 1. Stage U builds on it.
- [ ] A flat page, live screen left and phone right. It must be a finished page before any 3D. Everything a visitor can press is a normal HTML control with a plain status line beside it, so a slow laptop and a screen reader both get the whole product. The 3D room is only decoration around it.
- [ ] **It is already typing when you arrive.** No Start button. When the page is really in view, the visitor's own copy starts, and one marked sample record goes in by itself through the real path, once per visitor, also after a reload. It uses only proven letters. Until the machine is ready the page says "Starting the old computer". If the visitor presses Save while the sample is still typing, their entry goes in line, says so, and nothing jumps: `save_during_the_sample`. Then the empty form waits for the visitor, with one main button, **Save**, and everything else quieter: the strip, the three names and the extras come after the first Saved or behind "More". It is never a recording. Pages opened in the background, and link readers, start no machine.
- [ ] One thin strip under the old screen shows the bytes that just changed in the file, with the word just typed in them, and one link to download that file. Only a role that may see every field in the file gets the strip or the link; the server decides.
- [ ] Three parts are named on screen, small: the one that types, the one that only reads the file, the one that cuts the power.
- [ ] Old-screen extras: words like `F2=Save` become buttons for the person who holds the keyboard; text can be selected and copied; the size is remembered.
- [ ] A QR code pairs the visitor's own phone with the same guest shop. A visitor who is alone can open a **second pretend phone**, clearly labelled, to see the line and the "someone changed this" question.
- [ ] A closed "Try to break it" drawer holds: ten phones, pull the plug, wrong box, desk change, bad entry, "dry run" (types on a side copy and shows what would change, then throws it away), 20 real sample jobs in a row with a running clock. The words "in a minute" appear only if a full run on the live address took 60 s or less.
- [ ] One line near the form: "Only phones you connect can use this copy." It lists them, and the first visitor can remove one.
- [ ] "Open another old program" lists the ready ones, so nobody needs to upload anything.
- [ ] Load order, size limits and pinned packages exactly as `docs/look/BRIEF.md` B10 and B11, checked in CI.
- [ ] The first screen under the title is one line of plain text that says what this is, readable with scripts off.
- [ ] **Pass:** 360, 390, 430, 768, 1280 and 1440 px with no sideways scroll, first useful screen under 2 s on a slow phone profile, checks 5, 9 and 11 of `docs/look/BRIEF.md` B13. Checks 1 to 4 need a live machine, so they run in Task 11.

### Task 11: First whole loop, roles, many phones
**Files:** `apps/web/src/main.tsx`, `apps/web/src/session.ts`, `tests/e2e/`. **Needs:** 7a, 8a, 9, 10 for the first half; 7b and 8b for the rest.
- [ ] Guests need nothing. Owner and staff sign in through Amplify. If sign-in breaks, guests still work.
- [ ] Hidden fields live in `record_private`. Staff who may not see them do not get the live screen. Test `staff_cannot_read_hidden_value` through the Data API, the socket and receipts.
- [ ] `ten_phones_fifty_jobs`: 50 new rows, right order, 10 repeated taps add none. `same_details_twice_makes_two_rows`.
- [ ] `find_and_open`: a saved record can be found on another phone, from `records`, within 2 s of Saved.
- [ ] This task builds the keyboard lease, the desk job, the `record` event and the clash of two edits. A plain restore path through the database and runner is built here too, because its tests run here. Task 17 adds the owner's history screen, choosing a copy, undo and its preview. Lane 4 owns `keyboard.rs` all the way.
- [ ] A half-filled form can be shared: "Let someone else finish" (on by default for a shop's own staff, and it says so) sends the values already approved, as a draft with its own number and version. A coworker taps "Finish this one". The database claims the draft and makes its job in one step, by the draft's number and version; a second Save gets the first job back. So one draft makes one job, whoever taps first, and the first phone shows who finished it. A new phone shows "Your last 3 jobs" with their true state. Tests: `phone_dies_coworker_finishes_one_row`, `both_phones_tap_save_one_row`.
- [ ] `stale_phone_after_restore`: phone B sleeps, the book goes back, phone B wakes and shows Undone, not Saved.
- [ ] Keyboard lease, here and not later: one named session holds it, it expires, the line pauses until the desk job ends, late keys are refused. Tests: `two_people_one_keyboard`, `holder_disconnects`, `late_key_refused`, `person_and_driver_never_type_together`.
- [ ] The link works both ways: `desk_change_reaches_open_phone`. The owner changes a record at the old keyboard, the machine sends a `record` event, and a phone that has it open shows the new value without a reload. Hidden fields are never in that event.
- [ ] `two_people_take_the_last_one`: the second phone sees "Someone changed this" before one key is typed.
- [ ] Checks 1 to 4 of `docs/look/BRIEF.md` B13 on the live machine. For check 4 the runner is told to fail the file check, 20 times: the phone never says Saved.
- [ ] The whole main path runs with the model key empty, and again with a model that refuses every call, in CI.
- [ ] `own_name_in_ten_seconds`: from the tap on Save to Saved, measured on AWS with 4 boxes. The real number is published. If it is over 10 s, we do not say 10.

### Task 12: Weak signal and the practice copy
**Files:** `apps/web/src/phone/outbox.ts`, `apps/web/src/local/`, `crates/web/`. **Needs:** 1 for the send-later line; 6 for the practice copy.
- [ ] Jobs stay on the phone until the database answers. Cut the network after the tap, reload, reconnect: one row. While there is no signal the phone says Waiting and never Saved: `offline_never_says_saved`.
- [ ] Practice copy: js-dos hosted by us, same driver through WebAssembly, only for guests, labelled "Practice copy in your browser". It never holds a real shop's books. Its jobs live in the browser only and are never sent. Its good ending is "Saved in this browser", shown only after the checked copy and its receipt are stored together. First prove that js-dos gives us the 80x25 cells, colours and cursor, and shows letter table 860; if it gives only a picture, settle that before U2. It is a different emulator, so the lock, printer and letter tests of Task 2 run here too. On a phone, say "Practice copy available" with its size and load it only after a tap. Tests: `amplify_down_practice_works`, `reload_keeps_it`, `storage_full_is_not_saved`, `cut_during_save`.
- [ ] A second home for the practice page on GitHub Pages, linked in the README, because Amplify stops the whole site past its request limit. It works in a clean browser with nothing saved.

**Gate B, Jan 6:** 10 people, on their own phones, no help. Pass: 8 finish, 7 can say what happened. Stephen runs it.

## Stage C: the proof and the wow (latest by Sun Jan 10)

### Task 13: Pull the plug
**Files:** `bench/plug/`, `apps/web/src/desk/power.ts`. **Needs:** 11.
- [ ] The visitor chooses the moment: while typing, right after Save, or before the copy. The machine is really stopped and unsaved data is dropped. The page keeps the last bytes it saw before the cut and labels them "Last seen before the power stopped"; after recovery it says what really happened: thrown away, recovered, or already saved. It shows them beside the clean book, while the phone still refuses to say Saved.
- [ ] `plug_all_points` over the 11 points of Task 2c, at least 10 confirmed cuts each, so at least 110. Each run records the step it really reached and that the machine really died; a missed cut does not count. Then every accepted job, value, old row and receipt is compared with the expected book. **Pass:** 0 lost, 0 doubled, 0 surprise rows. The real count, the missed cuts and any failure are published. `poison_job_is_set_aside`. The program itself then opens the new record, not only our file reader.
- [ ] The usual way beside ours: the same half-typed record and the same cut, once with a "send fixed save keys" helper that we wrote, once with our driver, then both data files. Labelled "a common method, rebuilt by us". No company is named.

### Task 14: Learn a program
**Files:** `crates/finder/`, `apps/web/src/desk/learn/`, `docs/results/finder.json`. **Needs:** 6, 7.
- [ ] Copies in parallel. Repeat an unchanged run first, so clocks and counters are not mistaken for the cause. Change one box at a time. Try one ending per copy, then cut the keys to the shortest set that still works.
- [ ] Keys the screen calls delete, post, close day or purge are never pressed. Log the time of each file change against the last key: a hint for the save key, never proof.
- [ ] The first minutes already show something: labels, boxes and menu as plain cards, marked "rough, still learning".
- [ ] A form is published only after 5 different test records land, and then 5 more records the learner never saw. The verdict about one bad record was cut: a screen that stays open after a wrong value looks the same when the program never read the key, so the learner could not prove that the program refused it.
- [ ] A person fixes names as chips, and a fix survives the next learning run: `renamed_field_stays_renamed`. The learner asks the one question that settles the most.
- [ ] Two lists, reported apart. Product programs: SCCV, Alankar, Camera3, the DH cash register. Evaluation programs: the three the script was made on, plus the sealed one, as written down in 2d. **Pass:** at least one published form in each program, and every published form saves 5 of 5 new records the learner never saw. Forms that were not found or not published stay in the count. Its maps are compared with Task 4's corrected maps. Misses listed. Untouched first try shown beside the final one, and each later run says what changed since. A held-back record may count for the learner and for a language only if it was hidden from the learner and has that language's letters.
- [ ] The wall uses live copies: AWS when free, browser copies when not. No recordings.
- [ ] The learner leaves the shop a plain page they can keep: screens, boxes, limits, refusals. It also says how much it understands: "212 of 240 bytes of this record", with the unknown bytes in grey.
- [ ] Nova Lite names 60 labels, under $1. The right answers and allowed variants are written first, by someone else, and hidden from both methods. The scoring rule is written first. Same 60 for both; show wins, losses, ties and the real cost. Keep Nova only if it gets at least 6 more right than plain clean-up.

### Task 15: Person against machine
**Files:** `bench/twin/`, `Makefile`. **Needs:** 11.
- [ ] A person does 20 jobs at the old keyboard. The phone does the same 20 from the same books. Compare files and reopened screens. The bytes allowed to differ (clock, counters) are written down first. **Pass:** 20 of 20 records and reopened screens the same. Any other difference fails.
- [ ] Then 6 planted faults for both: wrong box, surprise question, name too long, lost signal, stop while typing, record changed at the desk. A seventh: two customers with the same name; the wrong customer is always a fail. Count what was stopped and what got through, and show both sides next to each other.
- [ ] A plain typer with no checks, built fairly, runs the same 20. Show its score, even if equal.
- [ ] Show it step by step: plain typer beside ours, a lost reply and a retry, and the first step where the two differ, marked.
- [ ] Save the starting books, task texts, the person's keys, final hashes, reopened screens and the list of allowed differences. `make prove` prints the table from a clean clone, using only programs we may share, and names any file a person must fetch from its maker: it runs the machine and the plain typer again and checks the person's saved results, marked "recorded".

### Task 16: Owner setup, upload, take it with you
**Files:** `apps/web/src/setup/`, `apps/web/src/desk/files/`. **Needs:** 5 to start; 11 and 14 to finish.
- [ ] Add staff, choose hidden fields, publish forms. Before a form goes live the owner sees the exact start-up lines and which box goes to which column. Upload: 20 MB limit, own locked machine, question "who made it and what does the licence say". Test `rented_program_upload_stops`.
- [ ] "Download my shop" zip runs with no part of ours. Restore any copy. The zip also holds each table as plain CSV, and a list of jobs with times and results. **Pass:** a person who did not build it opens it on a clean computer with a clock running and finds the record; restore, then the row count matches that copy.
- [ ] Upload asks for country, language, time zone, which drive letter the program lived on, and whether other PCs use the same files. A start-up doctor names known failures in plain words: missing hardware key, Runtime error 200, memory, a serial port, a second program that prints.
- [ ] Try a real day on a copy first: the owner enters yesterday's jobs by phone and gets three comparisons (count, total, printed slip). The old PC stays the only one that writes until the owner agrees. If both could write, stop and say so.
- [ ] One QR by the counter sets up a staff phone: form and layout, never a sign-in. Phones have names ("counter", "yard"), and the receipt says which one sent it. The owner can pause the line or set closing hours; jobs wait and phones say why. With two shops, the shop's name is in the header before Save.
- [ ] One promise next to the price: "Take your files and leave any time. We keep what was saved. We do not score your staff." The tables match it.

### Task 17: The old PC, edits, conflict, undo
**Files:** `apps/web/src/desk/history/`, `apps/web/src/desk/undo.ts`, `crates/runner/src/replay.rs`. **Needs:** 11.
- [ ] The old PC opens the live screen and uses the keyboard lease from Task 11. Giving it back stores a `desk` copy. The owner sees who holds the keyboard.
- [ ] Edit with the version seen. Test `desk_change_makes_conflict`, with "keep mine" and "keep theirs".
- [ ] Compare any two moments in the history and see which boxes changed.
- [ ] Undo of an added record, on a separate copy, with a preview the owner approves. 5 separate adds, undo the 2nd, 4 remain, the program opens each, nothing else differs. The old clock is set to each job's own date during the replay. If numbers shift, the switch is refused. Printing is off during the replay, so no bill prints twice: `undo_prints_nothing`. That test first shows that a normal save of SCCV's parts order does print, because our emulator prints nothing by default and the test would pass for the wrong reason. If 2h fails, the claim goes.

### Task 18: Extras
**Files:** one folder per extra under `apps/web/src/extras/`. **Needs:** only what each one uses.
- [ ] In this order, each with one browser test:
  1. **The old program's own bill on the phone** (only by the route that passed 2h). The bill as text, tied to its job, with share and "print again". A job is over when the port closes or after a quiet time set per program. A card "The printed bill says" compares name, amount and date with the file and shows any difference. It never decides Saved. The app never repeats a program's "printed" when nothing was caught. The owner may add the shop's letterhead once.
  2. **"Watch it again"** under every Saved: what really happened in that one job (cells and keys for typed work; the chosen copy and file check for a restore), played back in the browser and labelled "replay of your entry" with its time. Same hidden-field rule as the live screen, deleted with the guest shop. It is never used in place of a live run, and the learn wall still shows no replays.
  3. **"Will it work for my shop?"** for the IT person. Five boxes to tick, or a photo of the screen with no customer names on it. It ends in one of two answers with the reason: something stops it, or only a try can tell. It never says "works", because a list of files cannot prove that. A grid shows each file and screen as works, partly, not found or not tried. Printable on one page.
  4. Closing-time list, with the age of the oldest waiting job. Our alarm uses the same number.
  5. Which box lost letters.
  6. Find entries made with a wrong field name.
  7. Price preview on a copy.
  8. **AI assistant connector.** It can only read at first, and each tool says "writes: yes" or "writes: no". A save needs a preview of the exact values, valid 5 minutes, one use, with a person's yes. No answer means no. A daily limit. It stops while any job is unsure.
  9. "Send this to my helper": the old screen as text, the job state and the last step, with hidden fields taken out, through the phone's own share sheet.
  10. "Is it in the file yet?" guess on `/proof`.
  11. Read the saved record aloud, from the file and not from what was typed.

### Task 19: `/proof` and the reviewer's page
**Files:** `apps/web/src/proof/`, `docs/JUDGE.md`. **Needs:** 1 to start with empty result files; 13, 14, 15 and 20 for their numbers. Without Task 20 the time sum says "machine timing".
- [ ] One table, one row per program: maker, year, screens found of how many, saves proven, hand corrections, misses by name. Then the plain typer beside ours.
- [ ] A small time sum the visitor can change: minutes per record x records a day, with the formula shown. It starts from our own timed test, never from a guess about shops. Without that test it shows machine time, labelled so, and claims no saved minutes.
- [ ] While we build, an empty result says "not run yet". The release fails on an empty or old result. Each line carries a mark: checked in the file, said by the program, guessed, or not known. A list of claims we corrected, with dates. Each source says what it proves.
- [ ] **Other ways to do this**, fair and with links: show the old screen on a phone, redraw a text screen as touch buttons, read the old files and add screens, rebuild the program, or ours. Say who each suits better, for example many people at once. Prices beside our measured cost, each with its limits: about 60 euros per user for one emulator, $166 per session for one server, $5,000 to $40,000 for one consultant's project. Opened again on publish day. No company is called worse.
- [ ] Four answers for a careful reader, one line each. "Is it only an emulator?" For a stable program, keeping it is a real answer; we add the phone form it never had. "Is reading safer than typing?" Yes, and reading cannot take a new job; we type into a copy, and the book moves only after a separate check. "Is it remote desktop?" With remote desktop you work the old screen with your thumbs. "Why not rewrite it?" Sometimes you should; the page says when.
- [ ] "Will not work if" in plain lines: pictures instead of text, a hardware key, several PCs that write to the same files, a program you only rent, letters we have not proven. A failure table: what breaks, what the person sees, what happens to their entry.
- [ ] Results, plug count, cost per shop and per saved record with a calculator for the visitor's own numbers, what will not work, the losing design the model shows. A live view of one memory read and the key it led to. Drop in two files and compare them in the browser.
- [ ] Plain HTML text, no login. Test: the page has every number with scripts turned off.


## Stage W: worldwide (runs beside B and C, latest by Sun Jan 10)

**The aim:** shops in any country or US state, when their program, keyboard, letters and files pass our checks (the "Will not work if" list in Task 19). The page says exactly which languages, programs and places we tested, and what an untested one still needs. "Worldwide" is a list of passed tests, never a slogan.

**What is real already (measured on a Mac, Dec 30):** 18 language setups (17 languages, Portuguese in two letter tables) typed into the emulator, shown on its screen and stored by DOS with the right bytes: English, Spanish, French, German, Portuguese (two tables), Turkish, Polish, Czech, Hungarian, Icelandic, Lithuanian, Greek, Russian, Bulgarian, Ukrainian, Hebrew, Arabic. Hebrew and Arabic still need their order and joined shapes handled. No real business program in most of them yet.

**The danger this stage exists for:** if we use the wrong letter table, we type the wrong letter, read it back with the same wrong table, and call it Saved. The bytes match and the name is wrong. So letters are proven one by one, or not allowed. A matching file proves the bytes. A language needs more: the right letter typed, seen on the old screen, stored, and seen again after reopening.

### Task W1: Letter tables that are proven (latest by Sun Jan 3; part of the core)
**Files:** `crates/text/`. **Needs:** 1, 2a. Lane 3.
**Produces:** `Table::by_name(&str) -> Option<Table>`, `Table::sha() -> [u8;32]`, `encode(&str, &LetterMap) -> Result<Vec<u8>, Vec<BadLetter>>`, `decode(&[u8], &LetterMap) -> Result<String, Vec<BadByte>>`. It never puts in a stand-in letter on a path that decides Saved.
- [ ] Tables: 437, 737, 775, 850, 852, 855, 857, 858, 860 to 866, 869, Mazovia, Kamenicky, KOI8-R, KOI8-U, Ukrainian 1125, Bulgarian MIK, Hungarian CWI-2. Names, never only numbers. The euro sign is a choice per program, never a guess. A program with its own font and keyboard driver (the Persian one) gets its own map, tied to its version.
- [ ] SCCV and Camera3 are 860, with a count on their own files from 2026-12-30: the bytes spell "não" (5 times in SCCV, 21 in Camera3) and "DESCRIÇÃO" (15 in Camera3) in table 860, and 0 times in 850. fluxo-caixa is the other way round: "não" 32 times in 850, 0 in 860. Keep that count as a script and file. The program's own screen, keys and stored letters still need the live test, big and small letters apart. The runner, browser and checker carry the same `tableSha`.
- [ ] Tests: `defined_bytes_match_reference` (an outside list), `undefined_bytes_are_rejected`, `double_letters_are_listed`, `every_other_byte_round_trips`, `wrong_table_is_not_saved` (plant 850 on an 860 program; it must stop), `sccv_screen_shows_descricao`, `table_unknown_blocks_letters`, `shared_box_lines_decide_nothing` (28 of the 48 line bytes are the same in 850 and 860), `telling_box_bytes_remove_a_table`, `raw_bytes_in_receipt`.

### Task W2: Find a program's letter table (part of Task 14's learner)
**Files:** `crates/finder/src/table.rs`. **Needs:** W1, 14's first version. Lane 8.
- [ ] Evidence in this order: the mark in a DBF file (byte 29, for DBF kinds that use it; a hint, not proof; zero means ask, and all 63 files in our four Brazilian programs hold zero); real words in records, help and screens tried against every table; line characters that differ between the tables; a font or letter page the program loads itself; then one question to a person, with pictures of the same word in each table left. If two tables remain, a letter is allowed only if every one of them gives the same byte and the same picture, and it passed the live test.
- [ ] Tests: `two_brazilian_programs_two_tables` (860 and 850), `mark_zero_means_ask`, `tables_that_agree_need_no_question`.

### Task W3: The phone in many languages, every state and time zone
**Files:** `apps/web/src/words/`, and the same list for both apps. **Needs:** 1 for the English list, which Task 9 uses; 9 to finish. Lane 6. Stephen.
- [ ] Every word a person sees is in one keyed list from the first day. CI fails on a word outside it and on a missing state.
- [ ] 20 languages drafted: English, Portuguese (Brazil), Spanish, French, German, Italian, Dutch, Polish, Czech, Hungarian, Turkish, Greek, Russian, Ukrainian, Bulgarian, Serbian, Hebrew, Arabic, Persian, Hindi. A language that a fluent person read on a real phone, every state, is marked "checked by a person", with the date and the exact version of the words; a changed sentence loses the mark until it is read again. The others say "draft translation" on the page. The Saved, Refused and Could not tell lines of a draft language also show the English words.
- [ ] The phone's language and the old program's letters are two things. Hindi works on the phone, but no letter table here can store Hindi, so names go in as the shop already writes them. The page says so.
- [ ] First to be checked: Portuguese, Spanish, German, then what our volunteers speak.
- [ ] Plurals by each platform's own rules, web, iPhone and Android tested on one shared set (Polish 0, 1, 2, 5, 12, 22; Arabic 0, 1, 2, 3, 11, 100), dates and numbers in the reader's way, long words tested at 40% more length: `queue_plurals`, `long_words_do_not_push_save_off_screen`, `offline_words_exist_in_every_language`.
- [ ] The phone's language is the reader's. The old program's own words stay as they are, inside their own language mark. The phone never translates a customer's data.
- [ ] Every shop has a country and a time zone. Phone, tax and postcode patterns come from the learned form, never from the country; they warn and never refuse. Money shows the currency only if the old screen names it, and is never converted. Tax stays the old program's job.
- [ ] `every_us_state_clock`: all 50 states and DC, by named time zone, never guessed from the state: Phoenix (no clock change) and the Navajo Nation (which changes), Honolulu, and a state with two zones, where the person picks. `fractional_hour_zones`: India (+5:30) and Nepal (+5:45). `clock_changes_while_running`.
- [ ] `three_phone_languages_one_book`: a Portuguese, a Spanish and an English phone put three records in one 1994 book, one line, each reading its own words. **This is the worldwide moment in the film.** It shows three phone languages, not three old-program languages, and we say it that way. The ten-phone film run is tested with those three languages in it.
- [ ] Paper slips on the desk, one per language, that a visitor can drag onto the phone. Each also has a normal button. A slip only offers a language whose words were checked. A slip whose letters the open program cannot store shows that on the phone before Save, or offers the disk of a program that can.

### Task W4: Right to left
**Files:** `crates/text/src/order.rs`, phone layout. **Needs:** W1, W3. Lanes 3 and 6.
- [ ] The phone form turns around for Hebrew, Arabic and Persian; typed values choose their own direction; the old screen's grid is never mirrored or re-ordered; it shows what the program put there.
- [ ] Old programs store these letters in screen order or in reading order, and some store Arabic letters by shape. `order` and `shaped` in `LetterMap` say which. Use a tested library for the reading order, never a plain reversal. Numbers, minus signs, brackets, slashes and Latin words inside keep their order. If the order cannot be known, ask.
- [ ] Tests: `hebrew_both_orders_work`, `persian_word_there_and_back`, `digits_inside_persian_keep_order`, `phone_mirrors_and_old_screen_does_not`, `arabic_joined_forms`, `persian_only_letters`, `hebrew_with_latin_part_number`, `minus_brackets_and_slash`, `unclear_order_is_reported`.

### Task W5: Real old programs from other countries
**Files:** `programs/<id>/`. **Needs:** W1, 6. Lane 3. Rights checked first, as in Task 4.
- [x] German: Kiosk, an order program from 1991 to 1993 (MIT with exceptions). Say "rebuilt in [the real year] from its 1990s source", never "the original file", and keep the hashes of both. It keeps an index that it writes only when it closes, so close it before the file check. It crashes on a letter typed into an empty list, so fill the lists first. Its price box stores zeros in version 1.2C, so it proves German letters and dates, not prices. **Done with customers, not orders:** 5 of 5, but the program may not be shared yet (`docs/spikes/w5.md`).
- [x] Portuguese with a different table: fluxo-caixa, cash flow, 1999 (Apache-2.0, table 850). It proves that one country is not one table. **Done:** 5 of 5, `programs/fluxo/`.
- [ ] Dutch: a catalogue program from 1990 or 1992 (MIT). Persian: a warehouse program from about 2001 (MIT in its README; its zip also holds other people's tools, which we do not share). It brings its own font and keyboard driver, so it is the hardest and the most striking. **Dutch done:** 5 of 5, the program itself waits for a decision on one bought library. **Persian not run:** its licence is not clear enough.
- [ ] We found no openly licensed DOS business program in Polish, Russian, Italian, Greek, Turkish, Hebrew, Arabic, Chinese, Japanese or Korean. Search once more; ask Stephen before anyone writes to a maker.
- [ ] First write down, per program, the letters, capitals, lengths and dates that matter (German: ä, ö, ü, ß; Portuguese: accents, ç, capitals). A language is on the list when 5 of 5 records that together cover that list were typed, seen, stored, reopened and passed the file check. Tests: `german_order_saved_with_umlauts`, `day_and_month_not_swapped`, `decimal_comma_kept` (on a program with a working price box, never the German one), `calendar_dates_match_a_known_list`, `accented_name_found_by_old_search` (Camera3). **There:** `day_and_month_not_swapped`, `decimal_comma_kept`, `accented_name_found_by_old_search`, and `german_customer_saved_with_umlauts` in place of the order. **Not there:** the order (a file our checker cannot read) and the calendar (no Persian run).

### Task W6: Machines near the shop
**Files:** `functions/template.yaml`, `docs/regions.md`. **Needs:** 8b, Gate B. Lane 5. Deem.
- [ ] AWS lists our kind of machine in 21 regions (price list of Dec 10). New Amplify runs a backend in 9. One app has one backend. So the machine, its checker and its S3 copies can sit near the shop, while names and jobs sit in the database in Virginia.
- [ ] `shops.region` picks the machine, image and bucket; it comes from the shop, never from the visitor. Turn on Sao Paulo, Frankfurt and Mumbai beside Virginia. A price in a list is not proof that it works for us: each region counts only after our limit is checked and one real checked save passed there. Cost per awake hour of a small machine (ESTIMATE from the price list): Virginia $0.037, Mumbai $0.037, Frankfurt $0.045, Sao Paulo $0.049.
- [ ] Tests: `shop_opens_in_its_region`, `server_book_work_stays_in_region` (runner, checker, files; downloads by the owner are apart), and the time from Save to Saved measured from each. Virginia stays the default.
- [ ] The page says where each thing is kept. It never says "your data stays in your country". A shop that needs its names in Europe needs a second app in a European region that has every part, which we have not tested: write the steps, try them once if the free plan allows a second app, and say what we did.

### Task W7: Japanese, one test (Chinese and Korean stay "not tried")
**Files:** `docs/spikes/cjk.md`. **Needs:** Gate B. Lane 3.
- [ ] Our emulator cannot show these; DOSBox-X can, with its own way of holding the screen in memory. One half-day test: read one Japanese line and type one word through it. **Pass:** plan the second engine behind the machine interface and show it as a test, not a product. **If not:** the page says plainly that these are not supported yet.

**Gate W, Sun Jan 10:** `/proof` has one table for languages (letters typed and stored, real program, phone words checked by a person, right to left) and one for places (time zones tested, AWS regions with a real save). Each box says passed, failed or not tried, with its program and build. The page, film and article may say only what the table says, for example "tested with real programs in 4 languages; phone words checked by a person in 3".

## Stage U: the look

Task 10 uses the layout Stephen picks in U0 and the colours of U1. The flat live page passes before the 3D room replaces its still picture.

**The one layout rule that was missing:** a 640 px program plus a menu bar and a window frame cannot fit on the 680 px glass. So there are two views.
- **Room view (first view):** the old program fills the whole monitor, like a real 1994 screen. Phone beside it.
- **Close view (click the monitor):** the office desktop fills the browser, with menu bar, windows and icons, and the old program in its own window. Room for the phone column and the window frame is kept first; the program is 1280 px wide only if it then still fits, else 640, else the two stack. Letters are never under 8 px wide. The phone form is a column on the right, or goes below the program when they stack, so the job can go on. On a narrow phone show as many whole columns as fit (44 at 390 px, 41 at 360) and follow the box being typed. Esc goes back to the room.

### Task U1: Tokens, type, icons
**Files:** `apps/web/src/look/tokens.css`, `look/icons/`, `look/fonts/`
- [ ] Colours, spacing, times and easings from B5 and B7. Instrument Sans for the phone, Jersey 20 for the old desktop, Spleen 8x16 for the program. Our own 16 and 32 px icons. Test: contrast computed for every pair. Spleen has all Portuguese and German letters (checked). For each program, compare every letter it needs with the emulator's own picture; where Spleen lacks one, draw the emulator's shape.

### Task U2: The live screen
**Files:** `look/crt/`
- [ ] Each letter is always 8 screen units wide. Use the Spleen size that fits the display: 8x16 at pixel ratio 1, 12x24 at 1.5, 16x32 at 2, and 12x24 doubled at 3. No stretching, so it is sharp and readable at every ratio. Test: with effects off, our pixels equal the font's own, at each ratio. The practice copy sends the same letters, not a picture. Letters and colours drawn from the machine's own cells, dimmed with its age when the signal stops. **Pass:** B13 checks 1, 3 and 8 at pixel ratios 1, 1.5, 2 and 3, and the Portuguese customer screen sharp at 390 px.

### Task U3: The office desktop
**Files:** `look/desktop/`
- [ ] Menu bar, striped windows with hard shadows, drag, front and back order, icons, eight colour themes that never touch the program's own colours, start-up show that never hides a slow start.
- [ ] Windows, each with a real job: The old program, The line, Shop files, Learn a program, Proof, Will not work if, Trash (holds "Rewrite in the cloud, quote 2009.doc", which always comes back).
- [ ] Every window works by keyboard and has a normal button in the menu. Esc goes back or closes a window, M mutes, Z changes the view, T opens the themes, N starts another entry when the last one is settled. Letter keys work only when no field, question or old keyboard is in use, and can be turned off.

### Task U4: The room
**Files:** `art/room.blend`, `look/room/`
- [ ] Blender: our own separate monitor on a flat desktop box, desk, printer, order spike, disk drawer, lamp, power strip, bell, clock, sticky note, cat. Light baked twice, lamp on and off. Under 80,000 triangles and 1.2 MB. The still picture comes from the same camera.
- [ ] three.js after the page is quiet. Live picture as a texture only while the camera moves. The clock is a flat layer drawn once a minute, so the room can rest; screenshot tests freeze it and count only the room's own redraws. A rack of disks swaps the old program: each disk is one of our tested programs, with its country and year. **Pass:** B13 checks 6, 7 and 10.

### Task U5: Toys with a true job
- [ ] Power strip cuts the real machine. Slips on the spike are the real line. The printer prints the old program's own bill if 2h passed, else only our check, and says which. The drawer opens the real history. The bell fills the example. The cat sleeps on the warm monitor, purrs, and wakes when the power is cut. Phones keep Power, History, Receipt and the cat. No red button, knobs or fax machine.

### Task U6: Sound
**Files:** `look/sound/`
- [ ] The 12 recipes of B8, made in code, one key click per real letter. Nothing before a tap, always a mute button, muted at first on phones. Stephen tunes them by ear.

### Task U7: Sleep, wake, screen saver, small screens
- [ ] Power line, camera moves, screen saver only on the empty desktop with no job waiting. Reduced motion stops all idle movement. No 3D under 1100 px, and nothing useful is lost there.
- [ ] **Pass:** all 12 checks of B13, then `ui-self-heal` on each of the 8 main states, then Task 22. The 8: first visit, filling the form, waiting, typing, checking, saved, something to fix, coming back after a cut. Automatic tests cover every state in the contract, not only these.

## Stage M: the phone apps (runs beside B and C, never blocks them)

Rule: a late app task never takes time from Tasks 7, 11 or 13. Details, sources and traps: `docs/plan/MOBILE.md`.

### Task M1: One-hour phone tests (latest by Sat Jan 2)
**Files:** `docs/spikes/mobile.md`. **Needs:** 1.
- [ ] The six tests of `docs/plan/MOBILE.md` with their pass marks. A camera test that says "not sure" everywhere fails: 20 clear frames must each give every cell right: 2,000 at 25 lines, 3,440 at 43, 4,000 at 50. A size not tested stops before any key. Test 6 uses a tiny Rust sample with the same kinds of types, not the real core. An app shell with sign-in only goes to inside TestFlight by Jan 2. The camera, Android keyboard and Rust sample tests start at once and apart from each other; the rest start when their parts or keys arrive. Write down flat and tube screens apart, and Android, iPhone and bridge typing apart. A way of typing on a real computer passes only when one camera and one keyboard route work together on the same equipment. **If no such pair passes, old computer mode stops**, and the apps keep the form, the line, the scan and the lock screen.

### Task M2: The eye and the shared core
**Files:** `crates/eye/`, `crates/mobile/`. **Needs:** 3, 6, M1.
**Produces:** `read(frame: &GrayImage, last: &[Screen]) -> Result<Screen, Doubt>`, `Doubt { cells: Vec<(u8,u8)> }`, and through UniFFI a driver session that remembers its phase: `Session::start(map, job, Mode::OldPc)`, `session.see(screen) -> Action`. In `OldPc` mode the driver never asks for `CheckFiles`; its last step is the read-back on the screen. Tests: `same_screen_before_and_after_save_gives_different_keys`, `old_pc_mode_never_asks_for_files`. The full Swift and Kotlin release builds of this core pass here.
- [ ] It uses the shop's own letter table. If two letters look alike, it returns `Doubt`: `eye_uses_the_shop_table`.
- [ ] Tests on saved photos, with the emulator's own text as the truth: `straight_photo_all_2000_cells`, `tilted_photo`, `glare_is_doubt_not_a_guess`, `flicker_needs_equal_frames`, `portuguese_letters`. A sure but wrong letter fails the build.

### Task M3: iPhone app
**Files:** `apps/ios/`. **Needs:** 1 and the live sign-in, form and line. Old computer mode also needs M2 and M5. The two paths are built and tested apart in one app.
- [ ] Sign-in, the same forms and line, scan a VIN, barcode or our own QR label: it fills the form, or opens the record if the shop has it (bad check digit refused), background send, lock-screen "1994 is typing...", old computer mode. Account deletion inside the app. A demo account for Apple.
- [ ] Test the send-later line in five states: app open, in the background, closed by the phone, closed by the person, after a restart. Claim only the ones that passed, per phone. If jobs wait and the battery is low, say so: "3 jobs not sent. Battery 9%."
- [ ] Scan rules per box: code type, length, what to cut off. A scan that fits no box asks, never guesses. The reading and matching runs on our server or in our own core, not by turning a terminal screen into a web page.
- [ ] First outside TestFlight build by Mon Jan 4 with a working sign-in, form, scan and line. No empty screens. If the core loop (Task 11) is not ready, it goes on the first day it is, and the Jan 11 cut line does not move.

### Task M4: Android app
**Files:** `apps/android/`. **Needs:** as M3.
- [ ] The same, with direct Bluetooth typing where the phone allows it and a clear message where it does not. Signed file on GitHub Releases.

### Task M5: Old computer mode and the bridge
**Files:** `bridge/`, screens in both apps. **Needs:** M1, M2.
- [ ] A job goes to one place, `cloud` or `old_pc`, chosen before Save and never changed. An `old_pc` job never enters the send-later line, and a `cloud` job never sends keys. A shop has one `write_place` with a version, and each job carries both. Moving to AWS: stop new work, settle open jobs, bring the book in with an `import` job, which changes place and version in the same step. Old-place jobs are refused. Test `offline_phone_after_move`, both ways. Test `reconnect_after_old_pc_job_sends_nothing`.
- [ ] Moving back to the old PC: same stop and settle, export the head, check the files on the old PC, see the program open the right records, then change place and version together. The cloud book becomes read-only.
- [ ] One phone at a time holds the physical keyboard, for a limited time, by the bridge or by direct Bluetooth. Both stop when the time ends. After a break, read the screen again and ask about the unfinished job. The bridge stops taking keys when that phone leaves or its time ends. A phone with no signal cannot start a new old-PC job on an ended permit, so a move waits until every permit has ended. Test `two_phones_one_real_keyboard`, `move_while_a_phone_is_offline`.
- [ ] The old PC's own keyboard layout decides which letter a key gives. Type a short probe and read it back before the first job: `old_pc_layout_probe`. Only letters that came back right may be typed. If plain letters fail too, no typing until the layout is fixed. Test again after a new keyboard.
- [ ] Phone reads the screen, sends one key group, reads again, and stops on any doubt or a wrong box. At the end it opens the record again and compares every field. Result text: "Read back on the screen".
- [ ] Tests: `camera_moved_stops`, `person_typed_meanwhile_stops`, `bluetooth_lost_mid_word_stops_and_says_where`, 20 of 20 records right on DOSBox under Windows.
- [ ] A real old PC with a tube screen, if we can borrow one. If not, the film says it is a Windows PC.

### Task M6: Lock-screen sender
**Files:** `functions/notifier/`. **Needs:** 1 and recorded events to start; 5 for the real `state_events`; the Apple and Google keys.
- [ ] One message per change of state, never per key. Each has its own number and carries `stateVersion`; an older one is ignored, and the app asks for the true state when it opens. It says the program's own year or name, in the phone's language. Tests: `saved_after_undone_is_ignored`, `same_message_twice`, `lost_message_is_repaired_on_open`. Keys in Secrets Manager. If Apple or Google is down, saves go on.

**Gate M, Mon Jan 11:** no approved iPhone link means every iPhone download line comes out of the page, film and article. An app part that fails its test is cut, not described.
