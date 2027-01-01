# Where Deem's SQL differs from the text

Read at `origin/lane/machine` 43dbd53 (it holds `lane/tables`, `lane/checker` and `lane/driver`). The text is `CONTRACT.md` and `DATABASE.md` in this folder, as they are on `main` since Jan 1. Line numbers are those of the file `migrations/2026123123xxxx_<name>.sql` in that commit. This comes from reading. None of the SQL was run for it. So a line can be wrong: if the code does it already, tell us and we take the line out.

T = touches the tables, so better before the first deploy. Sorted by harm.

## A. Something wrong can be kept, or somebody sees what they may not

| # | Function | What it does now | What the text asks | Why it matters |
|---|---|---|---|---|
| 1 T | `may_open`, `shop_picture(for_role)` | The role goes into the signed ticket of the door, and the machine asks for a picture by that role. There is no `rightsVersion` | One number per person and shop, in the ticket, in every picture and in every `JobAnswer`. The machine reads for a session, never for a role that it was told. A change of rights sends a message to the running machine (point 67). `gatekeeper_calls.sql:51`, `machine_calls.sql:280-292`, `ticket.ts:4`, `ticket.rs:22` (`deny_unknown_fields`, so the ticket and both readers change in one step) | Somebody who was an owner this morning keeps seeing the hidden boxes and the old screen until the ticket ends, up to 60 minutes |
| 2 T | `session_of`, `take_keyboard`, `begin_try` | The session of a member is the user id | One session for each sign-in (point 73) | Two phones of one owner count as one person at the keyboard, so both can type into the old program at once |
| 3 T | `claim_next`, `begin_try` | No number of the runner. The same machine that asks again gets the job that is already being typed, as a new try | Each attempt names its runner. The same runner that asks again gets the same try again, and no new one. The number of a runner counts inside one fence, only rises there, and a late `machine_ready` of an older one is refused (point 71). `machine_calls.sql:28-45,128-146` | Two calls that cross can type one customer twice. The fence and the attempt stop the older try from publishing, but the same book is typed into by two |
| 4 | `claim_next` with a `desk` job | While the lease still runs, a job that a stopped runner left goes back to `typing` | It ends `unsure` and is never typed again. `machine_calls.sql:142-146` | The keys of the person are gone, and the program starts from the head as if nothing had been typed |
| 5 | `preview_undo`, `preview_made` | The row that would go comes from the machine, and the checker does not see it | The checker judges the trial book first and alone writes the result. The preview has its own claim and attempt and never enters the line (point 64). `undo_restore_keep_mine.sql:140-164`, and `check_and_publish.sql:15-19,95-98` takes only a held job in `checking` | The person says yes to a picture that only the machine vouches for. The undo itself is still checked later, so the book stays safe |
| 6 T | `preview_undo`, `request_undo`, table `previews` | `seen_at` is set before the answer goes out, whoever asks, and one preview serves everybody (`undo_restore_keep_mine.sql:121-136,185`) | One preview for each person who asks. Only the ready answer to that person holds `previewId`, so `seen_at` is not needed | One person can confirm an undo that only another person has looked at, and an answer that got lost counts as seen |
| 7 | `keep_mine` | Copies the old request with its device and its form version, and does not check the values again (`undo_restore_keep_mine.sql:46-55`) | Every check of `add_job` for an edit runs again with the rights of today, with the device of the caller and the form version of now (point 72) | A box that the person may no longer change goes in by this way |

## B. The phone says something untrue, or an entry gets lost for the person

| # | Function | What it does now | What the text asks | Why it matters |
|---|---|---|---|---|
| 8 | `is_over` | Every open job of a shop that ended becomes `dropped`, also one that was being typed | Waiting ones `dropped`, begun ones `unsure` (point 18) | `dropped` tells the person that nothing was typed, and that is not true |
| 9 | `find_records` | Cuts at 50 records and says nothing | A 422 `search_too_wide`, or the one record when the query is exactly its key | A customer who is in the book looks as if they were not there, and gets typed a second time |
| 10 | `receipt_view` | `hidden` is true or false, and it does not show a picked key with what the screen and the file had | A list of keys, the key box with `shown` and `found`, `restricted` on an edit, `file` and the row numbers on an undo, `sameAsRev` on a restore | The apps cannot prove the receipt, so a good save reads "could not tell" |
| 11 | `check_values`, `put_in_line` | `group` and the hidden boxes are not filled in. An add without `group` is refused as `missing_field`. An add with the picked key is taken | The database writes the fixed value and `""` for hidden boxes. A call that holds one of them, or the picked key, is refused | The apps do not send `group`, so every add from them is refused |
| 12 | `add_job` with an accepted draft | 409 `draft_was_sent` | The accepted job, with `draftId` | The second phone shows a failure although the entry is in the book |
| 13 | `job_view` and every call that gives back a job | No `shopId`, no `rightsVersion`, no `draftId` | A `JobAnswer` | The apps refuse an answer that does not name its shop |
| 14 | `preview_undo` | The first answer is `null`. `gone` has the names of the columns | `{ "state": "pending" }`, then one record by the keys of the form, `after: null` | The apps cannot read the preview, so nobody can undo |
| 15 | `private.enter` and others | 404 for a shop that is not there, not yours or over. 422 for `which_shop` | 410 and 409 | The apps keep an entry on 410 and have no meaning for 404 |
| 16 | `start_checking`, then `claim_next` | The return of the keyboard is recorded, but not which copy was frozen. When the runner is lost before the check, the job ends `unsure` (`machine_calls.sql:76-80,142-146,185-205`) | The name, the version and the hash of the frozen copy are stored before the keyboard is free, and a takeover checks exactly that copy | Finished work at the desk is thrown away although the files are there |

## C. Undo and smaller things

| # | Function | What it does now | What the text asks | Why it matters |
|---|---|---|---|---|
| 17 T | `check_job`, `write_check`, tables `checks` and `attempts` | No receipt of the add, no `otherRows`, no `grew`, no `machineDays` | The table "What the server gives the checker for an undo" | The checker refuses every undo, and for programs that date their files every save. The days and the other rows cannot be found out later |
| 18 | `new_request` | The device is the last one of the person, else a made-up number | The device of the session that calls, never a made-up one (point 73) | The receipt can name a phone that did not ask |
| 19 | `find_records` | `copy` is the hash of the head | The hash of the book at `rev` | The two fields of one record speak of two books |
| 20 | `receipt_view`, `set_state` | `reason` is cut at 200 only in `give_up` and `report_failure` | At most 200 everywhere | Small: all other reasons are our own short words today |

## New from the second reading

| # | Function | What it does now | What the text asks | Why it matters |
|---|---|---|---|---|
| 21 T | `check_job` for `desk`, `restore` and `undo` | Looks for the map with `form_id` and `map_version` of the job. These jobs have none, so the map is `null` (`check_and_publish.sql:21-28`), and the checker reads `held.map.text` before it starts (`functions/checker/src/judge.ts:63`) | The map has two columns of its own beside the request, and `check_job` always gives one (point 74) | No visit at the desk, no restore and no undo can be checked at all |
| 22 T | `write_check`, `apply_rows`, `undo_problem`, table `checks` | The shown rows (`records`) are stored in the column `row_changes` (`judge.ts:82`, `check_and_publish.sql:116-118,237-241`). The raw rows are thrown away | Two columns: `row_changes` raw, `records` shown. Publishing uses `records` | The preview has no row number, and somebody who stores the raw rows there, as the older text said, stops every save |
| 23 | `claim_next`, `report_failure` | A job goes back to `waiting` also when 60 are waiting (`machine_calls.sql:273-275`). That is right, and the text now says so: at most 61 open jobs | The same. The limit is only for new jobs | Nothing to change, only to keep |
| 24 | `request_undo` | A book that moved makes a job that ends as `conflict` (`undo_restore_keep_mine.sql:191-195`) | Before there is a job, a moved book is a 409 `book_moved` | The person gets a failed entry in the list for a wish that was never taken |
| 25 | every answer and message with a job, `find_records` | No limit for the size | A job that does not fit goes out without its receipt and with `receiptTooLarge: true`. One record that does not fit: 422 `answer_too_large`, and `op: "too_large"` on the live line (table "Units and starting points") | The apps do not read a larger answer, so the entry would say "could not tell" for ever |
| 26 | invitations | There is a table, and no function makes an invitation or lists who joined | `make_invitation`, `list_joined` | The first phone cannot take a joined phone out, because it never learns its number |

## New from the check of the second reading

| # | Function | What it does now | What the text asks | Why it matters |
|---|---|---|---|---|
| 27 T | a change of rights | No function changes a role yet, and nothing tells the machine | The change, the end of an open visit at the desk and the message to the machine in one transaction. Done when the machine confirmed, when there is none, or when AWS says that it stopped (point 67) | The old screen stays open, or the change waits for ever for a machine that is not there |
| 28 T | `programs`, `form_maps`, `check_job` | The key of a map is program, form and version (`shops_and_programs.sql:41-48`), and nothing says which one a desk visit, a restore or an import uses | `programs.checker_form` and `programs.checker_map_version`, copied into the job (point 74) | With two forms the server has to guess |
| 29 | `previews`, `request_undo`, `begin_try` | The undo reads the trial book from the preview when it starts (`machine_calls.sql:104-106`), and nothing ties the two together | The undo job names the preview in `previewId`. While it is open, the cleaner leaves that trial book alone (points 35 and 64) | An undo that waited in the line past `ends_at` can find its book removed |
| 30 | the cleaner | Not built yet. The text on that branch says that every copy without a check goes | It leaves every object of a running attempt alone (point 35) | A frozen copy could go between its upload and `start_checking` |
| 31 | `preview_made` | One reason for everything, `cannot_rebuild` (`undo_restore_keep_mine.sql:130`) | The runner may only say `cannot_rebuild`. The refusals of the checker have their own words, also `index`. `preview_failed` is for a fault of our own service, `preview_too_large` for a record that no message can hold | The person gets the wrong reason, or waits two minutes for nothing |
| 32 | `jobs.device_name`, `devices.name` | No limit for the length | At most 80 code points | The readers refuse a longer one |

What already fits: `request_undo` looks for a known request before it looks at the preview (`undo_restore_keep_mine.sql`, `asked_before`), so a repeated call gets its job also after the end of the preview.

## What Deem has already, and the text follows it

The author of a job (`made_by`, `made_by_session`), the hash of a record (`seen_hash`), the version after a delete (`put_record`, highest in `copy_records` plus 1), the accepted draft in `checks.proof` and `publish` that takes no other one, the picture under the lock of the shop, the comparison of the client's own body, completeness only for an add, 60 waiting jobs with `line_is_full`, and a machine loss that is counted before another machine takes over.

## New from real runs with your driver (Jan 1)

We let `crates/driver` of `lane/driver` 56cb0092 type one record into a fresh copy of each real program, on a Mac and not on AWS. "Saved" means: in the file, on the screen again after a new start, and accepted by the checker as far as it can go without the day of the server.

| Program and map | Result |
|---|---|
| Alankar, your map | Saved |
| Alankar, the map that our learner made by itself | Saved with the name AARON. With ZETA the record was in the file, but the program showed another address after the new start, and your driver said unsure. That was a fault of our map, and the learner now tests both ends of the list |
| Camera 3, the map of `main` | Saved. With a CPF whose check number is wrong, your driver stopped with the program's own words, "CPF Digitado é Inválido" |
| D H Cash Register, every map that we tried | **Not saved.** See 31 |

| # | Where | What it does now | What is needed | Why it matters |
|---|---|---|---|---|
| 31 | `crates/driver/src/page.rs:103`, `shown()` | Takes only blanks away around a value. The cash register fills the free part of a box with the sign 0x16 while a value goes in, so the screen shows `▬▬▬▬▬▬▬▬100077`, and `typed()` in `walk.rs` says "the box 'stock' does not show what was typed" | Read the fill signs as blanks. Our learner takes signs below 32 and the signs of frames as blank (`fill_as_space` in `crates/finder`) | No record goes into the cash register. Try any one, for example stock 100077. We do not know what comes after this box |
| 32 | `line` of a question in `map.json` | `find()` reads it as: the whole question stands on this one row. Our maps of Alankar and the cash register on `main` had a `line` on a window of several rows | Nothing on your side. We take the two lines out | Alankar ended unsure with our map and saved with yours |
| 33 | `crates/runner/src/book.rs:93`, `read_folder()` | Every folder inside the book is `Strange` | A decision. The cash register makes a folder `FORKED` with one file when it makes its first sale | Safe today: nothing is published. But a shop that has made one sale cannot be carried by the machine |
| 34 | The answer of the checker, `deletedPlaces` | Until now only a desk visit or an import could bring one | Nothing is refused or hidden by it. Keep it with the answer for an add or an edit from the phone too. It names a deleted record whose long text gave way to a new one | No screen of ours shows it yet |

## Calls that our screens need and the migrations do not have

The screens exist. Each one waits for its call and says so until then. Names are proposals, and the types are in `packages/contract` when they are there already.

| Screen | What it needs |
|---|---|
| Owner setup (16) | Start and finish an upload, the settings of the shop, staff and their roles, publish a form |
| The file window (11, 16) | The list of the copies with their receipts and the time when each was saved, the difference of two copies as this role may see it, a download of the newest copy. A restore takes its copy by shop and number, never from the machine |
| Trick 2, "cut after the save" (17) | Set the cut for one entry, take it back, and a message when it happened |
| Any screen with a guest | The role of the person who calls |
| The closing list and the old program's bill (18) | The time zone of the shop, the list for the whole shop, the text of the bill tied to its job |
| The lock screen (M6) | Give and take back the address of a phone for messages, and what stands in such a message |

## A proposal for better gates in the work order

This is only a proposal. `TASKS.md`, `DEEM_TASKS.md` and the dates in `PLAN.md` are Deem's plan, and we changed nothing there.

Today Task 5 wants all its tests at once (`TASKS.md:84-85`), and undo and restore are among them, although they are planned for later. Deem is away on January 1. The proposal keeps every test and only says when each group has to be green:

| Gate | What has to be green | Needs |
|---|---|---|
| 1. The first live save | One shop sees nothing of another one. Intake: the same number with the same body is one job. One claim, one save that the checker accepted, one publish. A new machine goes on where a dead one stopped | The list "Before the next live save" in `CONTRACT.md`, steps 1 and 2, and 3.1 to 3.4 |
| 2. The desk | A return that was accepted is checked, every other visit ends `unsure` | First 3.6 (the jobs that the database builds, and their map), then 3.7 |
| 3. Edit and restore | The edit tests, Keep mine, the restore tests | Step 4 |
| 4. Undo | The preview with its own claim, the refusals, the undo tests | Step 5 and the undo of the checker |

One sentence in Task 7 does not fit the rule any more: "If only the runner restarts while a person is at the keyboard, it joins the same running program again and keeps their screen." The rule is now that such a visit ends `unsure`. It is simpler, and nobody has to prove that the new runner knows every key that the old one sent. If Deem has built the joining already, we should talk about it first.

## Where the new text asks more than our answers of Dec 31

| Answer in `PLAN.md` | What is different now | Why |
|---|---|---|
| Q5, "Nothing changes for you" | `null` stays allowed, and so does `cannot_rebuild`. But a preview now has its own claim and attempt, the checker writes its result, and it belongs to the person who asked | Without these, the person says yes to a picture that nobody checked, or that somebody else saw |
| Q5, the preview itself | `gone` holds exactly one record, by the keys of the form | The apps cannot read the names of the columns |
| Q5, the words in `details` | The old words stay. `index`, `preview_too_large` and `preview_failed` are new | The person gets the right reason, and can ask again after a fault of our own service |
| Q1d, `shop_id` | `add_job` asks for it too, from somebody in two shops | One rule for all calls |
| Q4, `records(meta, bytes)` | It refuses a book whose index is broken | `private.put_program` should know this way to fail |
