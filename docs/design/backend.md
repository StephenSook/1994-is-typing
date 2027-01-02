# Six tables before any SQL

These are the rules the migrations have to keep. The reasons are in [the database plan](../plan/DATABASE.md); "pt 12" means settled point 12 there. If a migration and this page disagree, one of them is wrong and gets fixed in the same commit.

## 1. Job states: who may move a job, and from where

| From | To | Who | When |
|---|---|---|---|
| (new) | `waiting` | `add_job` and the other visitor functions | The request is good. A wake is written in the same step |
| (new) | `conflict` | `add_job`, `keep_mine`, `request_undo`, `restore_copy` | The record or the book has moved since the person saw it |
| `waiting` | `typing` | `claim_next` | It is the oldest one, no job is active, the line is not paused |
| `waiting` | `conflict` | `claim_next` | The record, the head or the place that the request names has moved. Nothing was typed |
| `waiting` | `dropped` | `claim_next`, the end of a guest shop | The desk session has gone, or the shop is over (pt 1, pt 18). Nothing was typed |
| `typing` | `checking` | `start_checking` | Right after the save key |
| `typing`, `checking` | `typing` | `claim_next` | A new runner or a new machine takes over, and no check still holds (pt 31). The same runner that asks again gets the same try (pt 71) |
| `typing`, `checking` | `checking` | `claim_next` | A takeover with a good check, the same parent, request and map |
| `typing` | `unsure` | `start_checking` | Desk work: the time at the keyboard was over before it was given back |
| `typing`, `checking` | `unsure` | `claim_next`, `report_failure` | Desk work that was lost. Nobody can type again what a person typed |
| `typing`, `checking` | `conflict` | `claim_next` | A takeover after the shop went to another place |
| `typing`, `checking` | `waiting` | `report_failure` | The try failed and the limits are not reached |
| `typing`, `checking` | `set_aside` | `report_failure`, `machine_lost` | 2 failures caused by the job, or 3 machine losses in a row (pt 10) |
| `waiting`, `typing`, `checking` | `set_aside` | `claim_next` | 8 tries, whatever the reason. A runner that falls over on one entry must not do it for ever |
| `typing`, `checking` | `refused`, `conflict`, `unsure` | `give_up` | The runner says so. It can never say `saved` |
| `typing`, `checking` | `unsure` | the end of a guest shop: `claim_next`, `reserve_machine`, `machine_lost`, `end_guest_shop` | Something may have been typed, so nobody says that nothing was (pt 18) |
| `checking` | `saved` | **`publish`, and nothing else** | The checker's row fits in every column |
| `saved` | `undone` | `publish` of an undo or a restore | The new head no longer holds it |
| `undone` | `saved` | `publish` of a restore | The chosen copy holds it |

- `typing` and `checking` hold the line. A unique index allows one of them per shop.
- `saved` and `undone` change only together with the head. `refused`, `conflict`, `unsure`, `set_aside` and `dropped` never change again. A new try is a new request with a new number.
- Closing an `unsure` or `set_aside` job (pt 3) writes the time it was closed. Its state stays, because the state says what happened.
- Every change goes through one function, so the version goes up and the event is written each time. A job that waits always has an open wake, also when it comes back into the line.

## 2. Permissions

No role has a right on any table. All tables are in the schema `private`, which the Data API does not serve. Row level security is on for each of them as a second wall.

| Function | Database role | Second lock | Owner | Staff | Guest |
|---|---|---|---|---|---|
| `open_guest_shop` | `anon`, `authenticated` | a limit per address and for everyone | | | anyone |
| `end_guest_session` | same | the guest credential | | | own session. The first one also a phone that joined |
| `make_invitation`, `list_joined`, `end_guest_shop` | same | the guest credential | | | the first session |
| `inspect_invitation`, `join_guest_shop` | same | the secret part of the link | | | anyone with the link |
| `add_job`, `read_job`, `find_records` | same | member or guest credential | yes | yes, without hidden fields | yes |
| `keep_mine`, `preview_undo`, `request_undo` | same | same | yes | own jobs | yes |
| `take_keyboard` | same | same | yes | only if no field is hidden from staff | yes |
| `restore_copy`, `pause_line`, `resume_line`, `close_job` | same | same | yes | no | yes |
| `may_open` | `anon`, `authenticated` | the visitor's own sign-in or key, which the Gatekeeper passes on | yes | yes | yes |
| `reserve_machine`, `machine_started`, `machine_stopping`, `machine_lost`, `present_machine` | `service_role` | the Gatekeeper's key | no | no | no |
| `check_job`, `write_check` | `service_role` | the checker's key. `check_job` also wants the secret of the machine that asks | no | no | no |
| `machine_ready`, `read_head`, `claim_next`, `start_checking`, `renew_keyboard`, `publish`, `give_up`, `report_failure`, `shop_picture`, `next_preview`, `preview_made` | `anon` | shop, fence, one-shop secret and the number of the runner | no | no | no |

- `service_role` needs an AWS signature. The Gatekeeper and the checker both have one, so each also has a key of its own. The checker cannot reserve a machine, and the Gatekeeper cannot write a check.
- "Not yours", "not there" and "over" end in the same line of code: 410. No call of a visitor answers 404.
- The machine reads a picture for one session and never for a role that it was told. `rightsVersion` stands in the picture, in every answer with a job and in the signed ticket. Another number closes the line (pt 67).
- A person has one session for each sign-in (pt 73). Without the number of the sign-in in the token nobody gets the keyboard.
- `shop_id` may be left out in most calls. Then a guest credential says which shop it is, also when the caller has signed in, and one that is over gives 410. Without a credential it is the caller's only shop. Somebody in two shops gets 409 `which_shop`.
- A job number that the caller's own shop does not have: `null`, not 410 (pt 19). All three clients send the entry again on `null`, and keep it on 410.
- A field that is hidden and a field that does not exist get the same words.
- Somebody who may not see one field does not get the words of the old program either, because they can hold a value. They get our own words, and in the preview of an undo only the columns they may see.

| Answer | Meaning |
|---|---|
| 401 | No sign-in and no credential |
| 403 | A role that may not do this, or an old fence |
| 405 | Not a POST |
| 409 | The number was used for another request, somebody in two shops named none, or the machine is out of step. `details` has one word for the runner |
| 410 | No such shop, or not yours, or it is over. The same for an invitation |
| 413, 422 | Too long, or not an entry this form can take |
| 429 | Too many. The answer has no `Retry-After` |

## 3. Events

One row in `state_events` for each change of a job, written in the same transaction, also for the jobs that a restore moves.

| Column | Meaning |
|---|---|
| `event_no` | Goes up by one inside the shop, with no gap. `eventNo` in the snapshot |
| `state_version` | Goes up by one inside the job. An older one is ignored |
| `body` | `{id, kind, state, stateVersion, rev, queuePosition?}` and nothing else (pt 47). No name and no value |

A client that needs more asks `read_job`, which takes out what its role may not see.

## 4. Machine states

| State | Set by | Meaning |
|---|---|---|
| `reserved` | `reserve_machine` | One caller was told to start it |
| `starting` | `machine_started` | AWS has accepted it. Its id and address are known |
| `ready` | `machine_ready` | It has loaded the book of the present head |
| `stopping` | the Gatekeeper | A stop was asked for |
| `stopped` | `machine_lost` | AWS says it is gone |
| `failed` | `reserve_machine` | It never became ready in time. The next caller gets a new one |

- Each reservation gets a new fence. The fence only goes up.
- A machine is heard only when its fence is the newest, its secret fits, and its state is not `stopped` or `failed` (pt 33).
- A lost machine is counted once for each try, by the key of `attempts`. A late report after a takeover changes nothing (pt 11).
- `taken_over` and `dropped_try` are outcomes that do not count as a loss and do not set the count back (pt 32).

## 5. What a restore changes

| Thing | After the restore |
|---|---|
| Head | A new revision, with the bytes of the chosen copy. Old revisions stay |
| Records and hidden values | Those of the chosen copy. Each record that differs gets a higher `row_version`, so an edit that was opened before ends as `conflict` |
| Jobs the copy holds | `saved` |
| Published jobs the copy lacks | `undone` |
| The restore job | `saved`, and part of the new revision |
| `waiting`, `refused`, `conflict`, `unsure`, `set_aside`, `dropped` | Not touched |
| Receipts | Never erased. An old receipt is history |

An undo does the same for one job: that one becomes `undone`, every other one stays.

## 6. Places

| | `cloud` | `practice` | `old_pc` |
|---|---|---|---|
| Where the program runs | Our machine on AWS | The visitor's browser | The shop's own computer |
| Who decides the end | `publish` | The page's own checker | The person's screen |
| What the phone may say | Saved | Saved in this browser | Read back on the screen |
| Reaches this database | yes | never. `add_job` refuses it | never. `add_job` refuses it |

`write_place` and `place_version` of a shop change together, and only in an `import`. A job with an older `placeVersion` is refused when it comes in, and ends as `conflict` when it is claimed.

## Reasons

`reason` of a job is one of our own words, such as `record_moved`, or a sentence of the old program. Our words have only small letters, digits and at least one `_`, so a page can tell the two apart and translate ours.

| Word | State | Meaning |
|---|---|---|
| `record_moved`, `book_moved`, `place_moved` | `conflict` | The record, the book or the place changed since the person looked |
| `program_stopped_twice` | `set_aside` | The old program died or hung on this entry two times |
| `machine_stopped_3_times`, `tried_too_often` | `set_aside` | Our machine failed. Nothing is wrong with the entry |
| `shop_over` | `dropped` | The guest shop has ended |
| `person_gone` | `dropped` | It was their turn at the keyboard, and they had left. Nothing was typed |
| `lease_over`, `typing_lost` | `unsure` | Somebody typed at the desk. The time was over before the files were frozen, or the machine failed |

## Settled here

These were open in the plan. The rule stays; this is only its form.

1. **The evidence of the screen goes to the checker,** not into `start_checking` (pt 29). `checks` keeps it.
2. **Nobody sends what the program or the shop fills.** The form names the box of the key that the program picks (`rowKey`) and the boxes with a `fixed` value. An entry that holds one is refused. The database writes the fixed value, and an empty one for a box that the sender may not see, into the stored request. The hash of the request is over what the phone sent.
3. **The checker sends values by the form's own field names,** as a person reads them. The database splits off the hidden ones and makes the hash itself, so no hidden value can reach a hash that staff can read (pt 4).
4. **`publish` accepts only the receipt that the checker made.** The runner's draft has to be the same, field for field.
5. **`row_version` of a record that comes back** is one more than the highest it ever had (pt 5).
6. **A verdict comes whole or not at all.** `write_check` refuses one with a part missing or of another type, with 422, and writes nothing. A missing part would otherwise read as "nothing is wrong".
7. **A table without a form,** like a counter of the program, comes in `records` with `file` and no `formId`. It may move only when the map lists that file in `sideChanges`. It is no record.
8. **The preview of an undo is made by a machine.** So the first `preview_undo` answers `null`: ask again in a moment. The check of a preview, and one preview for each person, come with row 17.
9. **A lease at the keyboard** is 2 minutes, and `renew_keyboard` makes it longer while the person is there. A lease that is over cannot come back.

10. **Raw rows and shown rows are two columns.** `checks.row_changes` holds the columns of the file, `checks.records` the boxes of the form. Only `records` is published.
11. **What nobody can find out later is kept with the try:** the runner, the days of the old computer and the steps. Also the program, the map and the rows in other files.
12. **Every job has a map.** An undo has the one of its entry. A visit at the desk, a restore and an import have the one that the program names.

## Not built yet

drafts, `import`, an invitation to a real shop, a change of a role with its message to the machine, and the cleaning of old shops. `publish` refuses an `import` until its row of the plan.
