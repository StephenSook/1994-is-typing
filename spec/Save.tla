----------------------------- MODULE Save -----------------------------
EXTENDS Naturals, Sequences, FiniteSets

CONSTANTS Design, Sales, History, LossLimit
ASSUME /\ Design \in {"A", "B", "C", "D", "E", "F"}
       /\ Sales \in Nat \ {0} /\ LossLimit \in Nat /\ History \in BOOLEAN

\* Number requests by first arrival. Two identical sales have different ids.
\* History adds an approved undo of sale 1, then a restore.
Adds == 1..Sales
Undo == Sales + 1
Restore == Sales + 2
Limit == IF History THEN Restore ELSE Sales
Active == {"typing", "checking"}
Ends == {"saved", "undone", "set_aside", "conflict", "unsure", "refused"}
Values(s) == {s[i] : i \in DOMAIN s}
WithoutFirstSale(s) == SelectSeq(s, LAMBDA x : x # 1)

VARIABLES shared, claimed, jobs, books, dbRev, fence, tries, machine, upload, check, late,
          expected, target, phone, pending, audit
vars == <<shared, claimed, jobs, books, dbRev, fence, tries, machine, upload, check, late,
          expected, target, phone, pending, audit>>

Rev == Len(books) - 1
Book(r) == books[r + 1]
Current == Book(Rev)
InState(states) == {j \in DOMAIN jobs : jobs[j] \in states}
Held == InState(Active)
Open == InState(Active \cup {"waiting"})
Saved == InState({"saved"})
Shown == {j \in phone : j \in Adds}

\* Check the current book independently of the list of completed jobs.
NeverLost == (Shown \cup (Saved \cap Adds)) \subseteq Values(Current.rows)
NoLossOnCrash == machine.phase # "dead" \/ NeverLost
NeverDoubled == Cardinality(Values(Current.rows)) = Len(Current.rows)
\* With a shared draft both candidate ids name draft 1.
Draft(j) == IF shared THEN 1 ELSE j
OneJobPerDraft ==
    LET accepted == DOMAIN jobs \cap Adds
    IN Cardinality({Draft(j) : j \in accepted}) = Cardinality(accepted)
NeverSavedEarly == audit.timely /\ phone \subseteq Saved
OneActive == Cardinality(Held) <= 1
HeadOnlyMovesForwardFromParent ==
    /\ dbRev = Rev
    /\ \A r \in 1..Rev : Book(r).parent = r - 1
OrderKept ==
    /\ \A j \in DOMAIN jobs : jobs[j] # "waiting" =>
          \A k \in 1..(j - 1) : jobs[k] \in Ends
    /\ \A r \in 1..Rev : Book(r).job > Book(r - 1).job
OldRowsStay ==
    \A r \in 1..Rev :
        LET old == Book(r - 1).rows
            new == Book(r).rows
        IN CASE Book(r).job = Restore -> new = Book(target).rows
             [] Book(r).job = Undo -> new = WithoutFirstSale(old)
             [] OTHER -> SubSeq(new, 1, Len(old)) = old
CheckedPublish ==
    /\ audit.valid
    /\ Current.ids = Saved
    /\ Values(Current.rows) = (Saved \cap Adds) \cup {0}
RetryLimits ==
    /\ audit.limit
    /\ tries.bad <= 2 /\ tries.lost <= 3
    /\ Held # {} => (tries.bad < 2 /\ tries.lost < 3)

EveryAcceptedJobEnds ==
    \A j \in 1..Limit : (j \in DOMAIN jobs) ~> (j \in InState(Ends))

\* Row 0 belongs to the shop before any tap. It must survive every change.
Base == [rows |-> <<0>>, ids |-> {}, parent |-> 0, job |-> 0]
Idle == [phase |-> "idle", job |-> 0, base |-> 0, disk |-> <<>>]
Empty == [full |-> FALSE, rows |-> <<>>]
Fresh == [bad |-> 0, lost |-> 0, number |-> 0]
None == [job |-> 0, base |-> 0, fence |-> 0, attempt |-> 0, rows |-> <<>>]

Init ==
    /\ shared \in IF Design = "F" THEN {TRUE}
                  ELSE IF Design = "E" THEN BOOLEAN ELSE {FALSE}
    /\ claimed = 0
    /\ jobs = <<>> /\ books = <<Base>> /\ dbRev = 0
    /\ fence = 1 /\ tries = Fresh /\ machine = Idle
    /\ upload = Empty /\ check = None /\ late = None
    /\ expected = <<>> /\ target = 0 /\ phone = {} /\ pending = 0
    /\ audit = [timely |-> TRUE, valid |-> TRUE, limit |-> TRUE]

Accept(j) ==
    /\ j = Len(jobs) + 1
    /\ j <= Limit
    /\ j = Undo => 1 \in Saved
    /\ jobs' = Append(jobs, "waiting")
    /\ expected' = IF j \in Adds THEN expected ELSE Append(expected, Rev)
    /\ IF j = Restore THEN target' \in 0..Rev
                       ELSE target' = target
    /\ UNCHANGED <<books, dbRev, fence, tries, machine, upload, check,
                   late, phone, pending, audit>>

\* Repeated ids return current state. A missing publish reply also prompts
\* read_head first. A terminal request cannot go through the line again.
ReadAgain(j) ==
    /\ j \in DOMAIN jobs
    /\ phone' = IF jobs[j] = "saved" THEN phone \cup {j} ELSE phone \ {j}
    /\ pending' = IF pending = j THEN 0 ELSE pending
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, machine, upload,
                   check, late, expected, target, audit>>

Tap(j) == IF j \in DOMAIN jobs THEN ReadAgain(j) ELSE Accept(j)

Claim(j) ==
    /\ machine.phase = "idle" /\ pending = 0 /\ Held = {} /\ jobs[j] = "waiting"
    /\ \A k \in 1..(j - 1) : jobs[k] \in Ends
    /\ jobs' = [jobs EXCEPT ![j] = "typing"]
    /\ tries' = [tries EXCEPT !.number = @ + 1]
    /\ machine' = [phase |-> "loaded", job |-> j, base |-> Rev, disk |-> Current.rows]
    /\ UNCHANGED <<books, dbRev, fence, upload, check, late, expected,
                   target, phone, pending, audit>>

J == machine.job
Parent == machine.base
Matches(j, r) == IF j \in Adds THEN TRUE ELSE expected[j - Sales] = r
Result(j, rows) ==
    CASE j = Restore -> Book(target).rows
      [] j = Undo -> WithoutFirstSale(rows)
      [] OTHER -> Append(rows, j)

\* A wrong old row exercises the negative path through the checker.
Type ==
    /\ machine.phase = "loaded" /\ Matches(J, Rev)
    /\ machine' \in {[machine EXCEPT !.phase = "disk", !.disk = rows] :
          rows \in {Result(J, machine.disk), Append(Tail(machine.disk), J)}}
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, upload, check, late,
                   expected, target, phone, pending, audit>>

Freeze ==
    /\ machine.phase = "disk" /\ Design # "A"
    /\ jobs' = [jobs EXCEPT ![J] = "checking"]
    /\ machine' = [machine EXCEPT !.phase = "frozen"]
    /\ UNCHANGED <<books, dbRev, fence, tries, upload, check, late,
                   expected, target, phone, pending, audit>>

WritePart ==
    /\ machine.phase = "frozen"
    /\ machine' = [machine EXCEPT !.phase = "partial"]
    /\ upload' = [full |-> FALSE, rows |-> Tail(machine.disk)]
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, check, late, expected,
                   target, phone, pending, audit>>

FinishCopy ==
    /\ machine.phase = "partial"
    /\ machine' = [machine EXCEPT !.phase = "stored"]
    /\ upload' = [full |-> TRUE, rows |-> machine.disk]
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, check, late, expected,
                   target, phone, pending, audit>>

\* This read uses the stored bytes and parent, never the machine's disk.
Good == upload.full /\ upload.rows = Result(J, Book(Parent).rows)
Stamp == [job |-> J, base |-> Parent, fence |-> fence,
          attempt |-> tries.number, rows |-> upload.rows]
Checker ==
    /\ machine.phase \in {"partial", "stored"} /\ J \in Held /\ Good
    /\ check' = Stamp
    /\ machine' = [machine EXCEPT !.phase = "checked"]
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, upload, late,
                   expected, target, phone, pending, audit>>

\* A failed job breaks the streak of machine losses. Only the database
\* decides whether this job goes back to the front of the line.
Clear ==
    /\ machine' = Idle /\ check' = None /\ upload' = Empty

Stop(reason) ==
    /\ jobs' = [jobs EXCEPT ![J] = reason]
    /\ tries' = Fresh /\ Clear
    /\ UNCHANGED <<books, dbRev, fence, late, expected, target, phone, pending, audit>>

Reject ==
    \/ /\ machine.phase = "loaded" /\ ~Matches(J, Rev) /\ Stop("conflict")
    \/ /\ machine.phase \in {"partial", "stored"} /\ ~Good /\ Stop("unsure")

CountFailure(isLoss) ==
    LET count == IF isLoss THEN [tries EXCEPT !.lost = @ + 1]
                 ELSE [tries EXCEPT !.bad = @ + 1, !.lost = 0]
        stop == count.bad = 2 \/ count.lost = 3
        last == IF isLoss THEN tries.lost = 2 ELSE tries.bad = 1
        reuse == isLoss /\ ~stop /\ check # None /\ check = Stamp /\ Parent = Rev
    IN
    /\ IF reuse
       THEN /\ jobs' = [jobs EXCEPT ![J] = "checking"]
            /\ tries' = [count EXCEPT !.number = @ + 1]
            /\ machine' = [machine EXCEPT !.phase = "stored"]
            /\ upload' = upload /\ check' = None
       ELSE /\ jobs' = [jobs EXCEPT ![J] = IF stop THEN "set_aside" ELSE "waiting"]
            /\ tries' = IF stop THEN Fresh ELSE count
            /\ Clear
    /\ audit' = [audit EXCEPT !.limit = @ /\ ((jobs'[J] = "set_aside") = last)]

JobFailed ==
    /\ machine.phase \in {"loaded", "disk"} /\ J \in Held
    /\ CountFailure(FALSE)
    /\ UNCHANGED <<books, dbRev, fence, late, expected, target, phone, pending>>

\* The lost reservation leaves an active job until the sweep runs.
Die ==
    /\ machine.phase # "dead" /\ fence <= LossLimit
    /\ machine' = [machine EXCEPT !.phase = "dead", !.disk = <<>>]
    /\ UNCHANGED <<jobs, books, dbRev, fence, tries, upload, check,
                   late, expected, target, phone, pending, audit>>

Sweep ==
    /\ machine.phase = "dead"
    /\ fence' = fence + 1
    \* D restarts from the database pointer even if the store answered first.
    /\ books' = IF Design = "D" THEN SubSeq(books, 1, dbRev + 1) ELSE books
    /\ IF Held = {}
       THEN /\ Clear /\ UNCHANGED <<jobs, tries, audit>>
       ELSE IF Design = "C" /\ J \in Current.ids
       THEN /\ jobs' = [jobs EXCEPT ![J] = "saved"]
            /\ Clear /\ tries' = Fresh /\ audit' = audit
       ELSE CountFailure(TRUE)
    /\ UNCHANGED <<dbRev, late, expected, target, phone, pending>>

\* A pause after checking preserves a live writer. Take over the same job
\* under a new fence and attempt. No confirmed death has occurred.
Pause ==
    /\ machine.phase = "checked" /\ late = None /\ fence <= LossLimit
    /\ late' = check /\ fence' = fence + 1
    /\ tries' = [tries EXCEPT !.number = @ + 1]
    /\ machine' = [machine EXCEPT !.phase = "stored"]
    /\ check' = None
    /\ UNCHANGED <<jobs, books, dbRev, upload, expected, target, phone, pending, audit>>

Completed(j) ==
    CASE j = Undo -> (Saved \ {1}) \cup {j}
      [] j = Restore -> Book(target).ids \cup {j}
      [] OTHER -> Saved \cup {j}
Copy(t) == [parent |-> t.base, rows |-> t.rows, job |-> t.job,
            ids |-> CASE Design = "E" -> Completed(t.job)
                      [] Design \in {"C", "D"} -> Book(t.base).ids \cup {t.job}
                      [] OTHER -> {}]
Allowed(t) ==
    /\ t.fence = fence /\ t.attempt = tries.number
    /\ jobs[t.job] = "checking" /\ t.base = Rev /\ Matches(t.job, Rev)
    /\ t = check /\ t = Stamp /\ upload.full

\* Retry and takeover use the same publish gate. Restoration changes only
\* previously published jobs. The restore itself joins the new revision.
Commit(t) ==
    LET j == t.job
        ids == Completed(j)
        revised == [k \in DOMAIN jobs |->
            IF k \in ids THEN "saved"
            ELSE IF jobs[k] = "saved" THEN "undone" ELSE jobs[k]]
    IN
    /\ Allowed(t)
    /\ books' = Append(books, Copy(t)) /\ dbRev' = Rev + 1
    /\ jobs' = revised /\ tries' = Fresh /\ Clear
    /\ audit' = [audit EXCEPT
        !.timely = @ /\ books'[dbRev' + 1].job = j
                     /\ (ids \cap Adds) \subseteq Values(books'[dbRev' + 1].rows),
        !.valid = @ /\ t = Stamp /\ check = t /\ upload.full /\ Good
                    /\ jobs[j] = "checking" /\ t.fence = fence /\ t.base = Rev]
    /\ \/ /\ pending' = pending /\ phone' = ids
       \/ /\ pending = 0 /\ pending' = j /\ phone' = phone \cap ids
    /\ UNCHANGED <<fence, expected, target>>

Publish ==
    /\ Design = "E" /\ machine.phase = "checked"
    /\ Commit(check) /\ late' = late

WakeLate ==
    /\ late # None /\ late' = None
    /\ IF Design = "E" /\ Allowed(late)
       THEN Commit(late)
       ELSE /\ IF Design = "C" \/ (Design = "D" /\ late.base = Rev)
               THEN books' = Append(books, Copy(late))
               ELSE books' = books
            /\ UNCHANGED <<jobs, dbRev, fence, tries, machine, upload, check,
                           expected, target, phone, pending, audit>>

\* A answers from the disk and backs up later. B and C answer after a
\* store write. D answers from the store's list before the database follows.
TellFromDisk ==
    /\ Design = "A" /\ machine.phase = "disk" /\ machine.disk = Append(Current.rows, J)
    /\ jobs' = [jobs EXCEPT ![J] = "saved"] /\ phone' = phone \cup {J}
    /\ machine' = [machine EXCEPT !.phase = "promised"]
    /\ audit' = [audit EXCEPT !.timely = @ /\ J \in Values(Current.rows)]
    /\ UNCHANGED <<books, dbRev, fence, tries, upload, check, late, expected, target, pending>>

StoreDecides ==
    /\ Design \in {"B", "C", "D"} /\ machine.phase = "checked"
    /\ Design = "D" => Parent = Rev
    /\ books' = Append(books, Copy(check))
    /\ machine' = [machine EXCEPT !.phase = "copied"]
    /\ phone' = IF Design = "D" THEN phone \cup {J} ELSE phone
    /\ UNCHANGED <<jobs, dbRev, fence, tries, upload, check, late, expected, target, pending, audit>>

FinishSeparate ==
    /\ machine.phase \in {"copied", "promised"}
    /\ books' = IF Design = "A" THEN Append(books, Copy([Stamp EXCEPT !.rows = machine.disk])) ELSE books
    /\ dbRev' = Len(books') - 1
    /\ jobs' = [jobs EXCEPT ![J] = "saved"] /\ phone' = phone \cup {J}
    /\ Clear /\ tries' = Fresh
    /\ UNCHANGED <<fence, late, expected, target, pending, audit>>

Work ==
    \/ \E j \in DOMAIN jobs : Claim(j)
    \/ /\ pending # 0 /\ ReadAgain(pending)
    \/ Type \/ Freeze \/ WritePart \/ FinishCopy \/ Checker \/ Publish
    \/ Reject \/ Sweep \/ TellFromDisk \/ StoreDecides \/ FinishSeparate
Submit(j) ==
    IF shared /\ j \in Adds
    THEN IF claimed # 0
         THEN ReadAgain(claimed) /\ UNCHANGED claimed
         ELSE Accept(j) /\ claimed' = IF Design = "F" THEN 0 ELSE j
    ELSE Tap(j) /\ UNCHANGED claimed

Next ==
    /\ UNCHANGED shared
    /\ \/ \E j \in 1..Limit : Submit(j)
       \/ /\ Design = "F" /\ claimed = 0 /\ shared /\ Len(jobs) > 0
          /\ claimed' = 1 /\ UNCHANGED <<jobs, books, dbRev, fence, tries, machine,
                upload, check, late, expected, target, phone, pending, audit>>
       \/ /\ UNCHANGED claimed
          /\ (Work \/ JobFailed \/ Die \/ Pause \/ WakeLate)
       \/ /\ Open = {} /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars
FairSpec == Spec /\ WF_vars(Work /\ UNCHANGED <<shared, claimed>>)
=======================================================================
