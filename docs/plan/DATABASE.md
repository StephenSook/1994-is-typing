# The database

> Copied from our build plan. `PLAN.md` holds status and owners. This file holds the detail.

Owner: Deem (lane 2). Before any SQL, write the six small tables named in Task 5 into `docs/design/`.

**Tables.** Revision numbers belong to one shop. Keys: `copies(shop_id, rev)`, `copy_jobs(shop_id, rev, job_id)`, `copy_records(shop_id, rev, form_id, key)`, `checks(shop_id, job_id, fence, attempt)`. Every pointer to a revision includes its shop.
- `shops(id, kind, program_id, head_rev, fence, write_place, place_version, country, time_zone, language, region, paused_reason, ends_at)`; `members(shop_id, user_id, role)`; `guest_sessions(shop_id, credential_hash, made_from_invite, ends_at)`.
- `jobs(id, shop_id, seq, kind, request, map_version, body_hash, state, fence, attempt, job_failures, interruptions, receipt, state_version, superseded_by_rev)`. `request` is the whole CloudJob and never changes; the receipt is never erased; `state_version` goes up by one on every change.
- `state_events(shop_id, event_no, job_id, state_version, body)`: written in the same transaction as every state change, also those a restore causes. Phones and the notifier read from it. `attempts(shop_id, job_id, fence, attempt, outcome, at)`: one outcome per try, so the same failure is never counted twice. `drafts(shop_id, id, version, values, made_by, claimed_by, job_id)`. `devices(shop_id, id, name)`; the receipt keeps the name as it was on the day. `wakes(shop_id, job_id, asked_at, done_at)`: written in the same transaction as `add_job`.
- `machines(shop_id, reservation_id, fence, machine_id, url, secret_hash, state, started_at)` with states `reserved`, `starting`, `ready`, `stopping`, `stopped`, `failed`; `keyboards(shop_id, job_id, holder_session, lease, fence, until)`.
- `checks(shop_id, job_id, fence, attempt, parent_rev, parent_sha, sha, map_version, request_hash, diff, row_changes, checked_at)`: written only by the checker, and only when everything passed. A failed check goes to `check_failures` and can never be published. `row_changes` is complete: added, changed and deleted rows, with hidden values.
- `copies(shop_id, rev, sha, parent_rev, kind, made_by, at)`; `copy_jobs(shop_id, rev, job_id)`; `copy_records(shop_id, rev, form_id, key, row_version, hash, values, private_values)`: visitors cannot read it; `records(shop_id, form_id, key, row_version, hash, values)`; `record_private(shop_id, form_id, key, values)` for hidden fields; `previews(shop_id, id, target_job_id, expected_head, sha, diff, ends_at)`; `programs`; `forms`; `form_maps(form_id, version, map)`.

**For visitors:** `open_guest_shop()`, `add_job(job)`, `take_keyboard(request_id, shop_id?)`, `preview_undo(target_job_id, expected_head, shop_id?)`, `request_undo(request_id, preview_id)`, `keep_mine(request_id, job_id, row_version, seen_hash)`, `restore_copy(request_id, rev, expected_head, shop_id?)`, `pause_line(reason, shop_id?)` and `resume_line(shop_id?)` (owner). The phone makes `request_id` at the tap. The database looks for that number first. The same number with a different body is refused. The same request gives back that job as it is now and does nothing twice.

**For the Gatekeeper** (a secret only it holds): `may_open(shop_id, credential)` runs as the visitor. `reserve_machine(shop_id, secret_hash) -> (reservation_id, fence, state, must_start)`. The one caller told to start writes the machine number and address with `machine_started`. The machine itself reports `machine_ready` after it has loaded the right book. Everyone else gets `DoorStarting` until then. A failed or old reservation can be taken again. Two callers get one machine. The machine's secret is made by the Gatekeeper, stored only as a hash, and never appears in a `Door`, a log or a copy.

**For the machine**, each needs `(shop_id, fence, secret)`:
- `machine_ready(reservation_id, loaded_rev, loaded_sha, manifest_version)`: refused for an old machine or a wrong book.
- `read_head(job_id?)`: the present revision, file hash, and that job's state and receipt. After a lost reply the machine reads this before it types anything.
- `claim_next`: nothing while the line is paused or the shop is closed (work already begun is finished; resuming or opening time wakes the line). Otherwise the oldest `waiting` job by `seq`, set to `typing` in the same transaction with a new `attempt`. It gives the whole request, the map version, the parent revision and its hash. If a job was left active by an older machine, or by a runner on this machine that stopped, that one comes first under a new attempt, with any check it already has.
- `start_checking(job_id, attempt, evidence)`: for an add or edit, right after the old program's save key and before the frozen files are read; for desk work, after the freeze; for undo and restore, once the new book is ready. So "Checking the file" on the phone is true.
- `publish(job_id, attempt, parent_rev, sha, receipt_draft)`: the only way the book ever changes, and only from `checking`. The row changes come from the checker's `checks` row, never from the machine. One transaction: newest fence and attempt, `head_rev` equals `parent_rev`, a `checks` row that matches on every column, and the checks for its kind (below). Then the database adds the new `rev` to the receipt, checks the whole receipt, the head moves, the job is `saved`, `records` and the state events are written. In the same step the whole book as it now stands goes into `copy_records` (hidden values too), and exactly the jobs that are `saved` now go into `copy_jobs`. Revision 0 gets the same. Asked twice, it gives back that job as it is now.
- `give_up(job_id, attempt, state, reason)`: only `refused`, `conflict` or `unsure`.
- `report_failure(job_id, attempt, cause, reason)`: `cause` is `job` (the emulator died or hung on this entry while our runner was fine) or `machine`. Only the database sets `set_aside`: after 2 failures caused by the job, or after 3 machine losses in a row on the same job. The reason tells the two apart, and a machine loss is never called a refused record. The number 3 is ESTIMATE, set again after Task 2b.
- Who holds the line: `claim_next` takes it, `start_checking` keeps it, a takeover moves it. Only `publish`, `give_up`, or `report_failure` ending in `waiting` or `set_aside` frees it, in the same transaction. `read_head` changes nothing.
- **A dead machine cannot report itself.** The next machine, or the hourly sweep through the Gatekeeper, calls `machine_lost(reservation_id)` after AWS says it stopped. It first looks whether that try already published. It counts each lost try once, by the `attempts` key. A finished try that was not a machine loss sets the count back to 0. The third loss in a row also sends an alarm. Tests: `lost_report_reply_counts_once`, `late_report_after_takeover_is_ignored`.

**Taking over after a dead machine.** First read the job state, the book, and any check and stored copy. The Gatekeeper gives the new machine a key for that one stored copy and its evidence, and no other unpublished copy. For an undo or a restore, the machine that holds the job may also read the one approved preview or chosen copy. If the check, parent, request and bytes still agree, ask for a new check under the new attempt and finish. If not, drop that attempt and start from the head. Only a `waiting` job, or an active job the database hands to this machine, is ever typed. A refused, conflict, unsure, set-aside or undone job needs a new tap from a person.

**Checks by kind**, inside `publish`, against the stored request and not the machine's word:
- add: exactly one new business record, at a place that held none. Old business records are the same. Side changes (counters, indexes, memo files, a last-changed date) are allowed only if the map lists them, and each is checked; any other change is refused. The three row keys are the same row.
- edit: the same three keys, also equal to `editsRow.key`. Only the asked fields and listed side changes moved. Both `rowVersion` and `seenHash` must match the book when the job is taken in, before typing, and again here; if not, the job ends as `conflict`. A record that was changed and changed back, or deleted and made again, has a new version, so it is caught. Version numbers only go up, also through a delete or a restore. "Keep mine" sends a new request with the version on screen at that moment. "Keep theirs" writes nothing.
- add and edit: `asked`, `screenReadback` and `found` agree on every approved field, read with the recorded map version and its written rules for masks and spaces, and `askedBytes` equals `foundBytes`. Raw screen text is kept too. A character the old screen hides is marked "not seen on screen", never counted as seen. A missing field is a refusal.
- desk: the try records its starting head, session, lease and fence. `take_keyboard` puts a numbered desk job in the line. When it reaches the front, the database gives the lease to that session and starts the job in one transaction. If that session has left, the job is dropped and the line goes on. Every key needs the present lease. Giving the keyboard back freezes the files first, then frees the keyboard, and only that frozen copy can be published. The checker lists every changed row. When a lease expires before publishing, late keys are refused, the unfinished files are kept apart, the job becomes `unsure`, the line is freed and the head is loaded again. It publishes nothing later.
- undo: only on an add, only if nothing later touched that record. It needs a preview, made on a side copy, that the owner has seen and approved; `preview_undo` gives back its number, the head, the changed rows, the file hash and an end time, and only that exact file can be published. `expectedHead` is checked when asked and again at `publish`; if the book moved, it ends as `conflict` and a new preview is shown. Then exactly that row is gone and every later job is still there. A later desk change is rebuilt from its own checked before-and-after rows, on the side copy; each job keeps its program version and replay steps; if one step, an earlier undo or a restore cannot be rebuilt, the undo is refused and names that step. The first add becomes `undone` and the undo job `saved`, together.
- import (moving from the old PC to AWS): both writers are stopped and every permit has ended. The checker reads the uploaded book and lists what changed against the head. The owner sees that list and approves. Then the new revision, `write_place` and `place_version` change in one step. Test `import_and_place_move_together`.
- restore: the new book equals the chosen copy, byte for byte. Values come from that copy's own `copy_records`, but every record touched gets a new, higher `row_version`, so an old open edit cannot slip through: `edit_opened_before_restore_is_conflict`. Job states come from `copy_jobs`. The restore job itself is left out of that step, joins the new revision and becomes `saved`: `restore_does_not_undo_itself`. `expectedHead` must still be the head. Earlier published jobs the copy lacks become `undone`, those it holds become `saved` again, each with a new `state_version` and a state event. Waiting, refused, conflict, unsure and set-aside jobs are left alone.

**A second pair of eyes.** After the copy is in S3, the `checker` Lambda reads that object and its parent itself, checks both hashes and the present holder, compares them with the same Rust checker (WebAssembly, or the fallback of Task 2g), and writes `checks` with a secret only it holds. What stays the machine's word: how the record looked when reopened on the old screen. We say so on `/proof`.

**What "equal" means.** What a person first typed stays on that phone. Only values they approved are sent, for a job or for a shared draft. `asked` holds the exact values the person approved after the length, letter, capitals, date and number rules. Equal bytes prove the save. They do not prove that we use the right letter table, because a wrong table reads its own mistake back as correct. The letters need their own proof (`LetterMap.proof`, Task W1).

**A new shop** starts at revision 0 with a checked starting book that never changes. The machine gets the program number, manifest version, head revision and a key that can read only that shop's head and write only new copies. A missing or damaged starting copy stops the start with a visible error.

**Other rules.** One active job per shop, by a unique index on `shop_id` where `state` is `typing` or `checking`. Functions are `security definer` with a fixed search path. No direct table writes from visitors. A request for another shop's record gets the same answer as a record that does not exist. Before an answer leaves for a visitor, fields that role may not read are taken out; a cut-down receipt is never used as proof.

## Settled after a review of the contract (Dec 30)

Two outside reviewers read the contract and this file. These points were open. Deem decides the form in SQL; the rule itself is fixed.

1. A job that leaves the line before its turn ends as `dropped`. Nothing was typed. This covers a desk job whose session has gone.
2. A job never stays in `checking` for ever. The runner waits for the checker's row up to a set time, then looks at the head and ends the job as `unsure`, and the line goes on.
3. An `unsure` or `set_aside` job can be closed by the owner with a function of its own. Closing changes no book.
4. `hash` of a record covers only the fields that every role may see. Hidden values stay in `record_private`, are copied and restored with their copy, and never reach a hash that staff can read.
5. `row_version` only goes up, also after a delete and a restore.
6. For an undo, "later jobs are the same" means the same keys and the same values. Places in the file may move.
7. Guest sessions have a number of their own, a mark for the first session, and an end time. Invitations are rows with one use and five minutes. Only the first session can end the others.
8. The name of a device in a receipt is the name on that day.

The next ones come from the save model (`docs/spikes/2f.md`) and from the second review.

9. An old receipt is history. After a gap or a new start the phone asks again before it shows Saved as the state of today. Test it with two phones: `undo_on_one_phone_reaches_the_other`.
10. A third machine loss sets the job aside even when a good check is ready. The reason says so, and the owner can try again.
11. An attempt is known by its fence and its number together. Taking over is not a loss by itself. A late loss report for an attempt that is over changes nothing.
12. An old fence gets "old fence", never a job state. A visitor who asks again with the same request number gets the job as it is now, also when it is `undone`.
13. `checks` keeps the S3 version number of the exact object it read, next to its hash. The same bytes in a later revision are a new revision.
14. `add_job` checks the values against the form itself: no unknown key, no key hidden from that role, no empty required box, no value outside the choices, the length, or the letters. When a box's table has no proof, only A to Z, a to z, 0 to 9 and the space are allowed. The page checks the same, but a changed page can send anything.
15. The machine sends a `job` event only after it has read that state from the database. So no page ever hears `saved` before `publish` is done.
16. A key is taken only from the connection whose session holds the lease. `mine: true` goes to that connection only.
17. `publish` compares a restore's `sameAsRev` with the revision that was asked for, and accepts an undo only when its target is an `add`.
18. A guest shop past its end time publishes nothing. Its open jobs end as `dropped`.
19. `read_job` answers `null` for a number this shop does not have, also when another shop has it. The phone then sends the job again, which is safe because one number is one job.
20. An ended sign-in answers 401. The jobs stay on the phone and wait. Every other refusal carries a code, and the phone keeps that job aside with the code, so one bad job never blocks the next.

These come from the access test on the live Data API (`docs/spikes/2e.md`, 310 of 310 answers as expected).

21. The guest credential travels as the function argument `guest_credential` in the body of a POST. Never in the address: AWS writes the whole address into its access log. The functions refuse GET.
22. No role gets a grant on a real table. The page uses only functions. The one leak in the test came through a direct table read. `guest_sessions` lives in the schema `private`.
23. The key of `jobs` is `(shop_id, id)`. "Not yours" and "not there" end in the same line of code and give the same 404.
24. `claim_next`, `publish` and the other machine functions need the fence and the one-shop secret. The public key alone gets 403.
25. The limit on new guest shops sits inside `open_guest_shop` and reads the address only from `cloudfront-viewer-address`. It also needs a total for everyone. The free plan has no firewall rules of its own.
26. A search looks only in fields that the role may see. Otherwise the number of rows gives a hidden value away.
27. AWS's own check at deploy does not warn about a policy that lets everyone in. Every real function needs its own test that was seen to fail once.

These come from the plug test (`docs/spikes/2c.md`): 110 kills at 11 points of an add, 0 lost, 0 doubled. Its SQL in `spikes/2c/` is a first version to start from, not the real thing.

28. The save key alone writes nothing in SCCV. The record reaches the file when the program leaves the form. Freeze after that, and only when the emulator has no book file open. Each program's map says when its file is written.
29. The evidence of the reopened record comes after `start_checking`, so it travels with the check request and is kept in `checks`. `checks` also keeps the name of the stored copy, because a copy that is taken over has the old fence in its name.
30. `read_head` also returns the check of the present attempt. A machine that lost the checker's answer is stuck without it.
31. `claim_next` sets the state of a job it takes over: `checking` only if the check is good, its parent is still the head, and the request and the map are the same. Otherwise `typing`.
32. An attempt can be dropped, and an attempt can be taken over. Both are outcomes of their own. Neither adds to the count of losses, and neither sets it back.
33. A fence number is not enough. A machine whose reservation is stopped is refused, also while its number is still the newest.
34. After a machine publishes a copy it took over, its own book is old. It loads the new head before the next job.
35. A stored copy that never got a check is an orphan. The cleaner removes it.
36. Revision 0 is the book after one start and one exit of the program. SCCV rebuilds an index at its first start.
37. The checker sees that an index changed and that the map allows it. It does not read inside the index. The reopened record on the old screen is what shows that the program itself can find it.
38. The form says who picks a new record's code. SCCV asks for one: the driver takes the highest code plus 1 at the moment it types, and the receipt shows it.

From the security review of the phone apps:

39. A person can leave a shop on one phone, and a phone can delete its data while a join is still running. The server needs one call that ends a session or a joined device, so that an unused sign-in does not stay valid.
40. `add_job` checks the shop in the job against the shop of the caller's sign-in and refuses any difference with the same 404 as "not there". The phones check it too, but the database is the one that decides.
41. The free database sleeps after 5 quiet minutes and wakes by itself. After 7 unused days it pauses, and then a visit does not wake it: only `aws amplifygen3 backend resume` does. So one real save runs against the live site every day until judging ends on Feb 13, and it tells us when it fails.
42. A phone asks before it joins a shop, and it has to say which one. So an invitation can be looked at without using it up: the answer is only the shop's name, whether it is a guest shop, and when the invitation ends. A wrong, used or ended invitation gets the same 404. Looking is limited like opening a guest shop, so nobody can try codes.
43. The iPhone app is built against these calls, so please keep the names or tell us the new ones: `end_guest_session {guest_credential}` and `join_guest_shop {invitation}`, which answers a `GuestShop`. The Android app uses the same two. Both are proposals, they are not in the contract yet. `GuestShop` also needs the shop's name: the form shows it, so that a wrong shop is noticed.
44. The phone never sends the customer number (`code`). The machine finds the next free one. The buying group is always sent as N for a new record.
45. "Delete my data" calls the server first. When the server cannot be reached, nothing is deleted and the app says so. An account needs `delete_my_account`, also only a proposal.
46. No function gives a learned form to a phone yet. The apps carry the form of SCCV and need a call for any other program.
47. A push to a phone holds only `{id, kind, state, stateVersion, queuePosition, rev}`: no name, no value of a box. An older `stateVersion` is ignored.
48. An invitation is a normal link, `https://<our site>/join#<token>`, and the QR code holds that link. So a phone without the app can open it in its browser. The token stands after the `#`, because a browser does not send that part to a server and it stays out of logs. A label on a shelf or a folder is `1994:record:<form>:<key>`.
49. A phone registers for pushes with one call and takes itself out with another. "Delete my data" takes it out too.
50. Sleeping is not free. One sleep and wake costs up to 1.07 cents when all 2 GB are written and read, as much as about 17 minutes awake at rest (3.7 cents an hour, x86, Virginia, our sum from AWS's price list of December 31, 2026). So a machine should sleep only when nobody has used it for a while, and the time before sleep is a setting, not a fixed number. Please look at the first real bill before we trust this sum.
51. Only the runner's own user may go out, and only to the addresses it needs: the Data API and the storage. The emulator runs as another user, with no network and no secret. The test `emulator_cannot_reach_internet_or_secret` stays. The machine of test 2b had one (`INTERNET_EGRESS`), stored the text of each hook and gave it back at `/state`, and its role trusts the service without `aws:SourceAccount`. Do not copy these three into the real runner.
52. "Forget everything" in the browser should end the guest shop at the server before it wipes. That needs the call `end_guest_session` in the contract. Until then a copied key works until the shop ends by itself.
53. An answer or a socket message is never larger than 1 MB. The clients refuse a larger one. So a list of entries comes in pages.
54. A shop's own file can be hostile. The reader refuses lengths that lie and memos that many rows share beyond 16 MB. The runner still needs its own limit on memory and time.
55. The page may only print a check that the receipt carries. `ReceiptView` has no field for "still there after the program was opened again", so that line is hidden. Please add `reopenedSame` to the view when the runner writes receipts.
56. An entry whose answer got lost is asked about again with the same number, and sent again only when `read_job` says that the number does not exist. So `add_job` must stay safe to repeat, and "no such job" must never be the answer for a job that is still being written.
57. A receipt must carry every value that was sent, also `group`. Phones and page say "Could not tell" when one is missing.
58. `keep_mine` and `request_undo` must be safe to repeat with the same `request_id`, as `add_job` is.
59. `read_job` gives two different answers: `null` when this shop has no such number, so the phone may send it again, and a 404 when the caller has no shop (any more), so the phone keeps the job.
60. A step with `waitFor` or an answer with `whenShown` can have an optional `line` with the row, column, width and full question. The server driver should compare the same whole line with repeated spaces reduced to one before it sends a key.
61. In one transaction, lock the shared draft in its shop and check its version. Return its existing job or claim the draft and create its one job, even if two phones send different numbers.
62. Starting records have `rev = 0` and `row_version = 1`.
63. On an SCCV add only the generated key box may be absent from the submitted values. Read its number from the new row and match all three receipt keys. Check every submitted field, including `group`.
64. The stored preview never changes after it is made. The checker follows the `previewId` of the undo job, checks target and head, and compares `previews.sha` with the new book.
65. A left out `shop_id` counts only for a caller with exactly one shop. Somebody with more gets `which_shop`, and a wrong shop gets the same 404 as an unknown one.
