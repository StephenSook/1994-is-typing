"""The database rules and both readers of test 2c, without killing anything. About 4 seconds.

  PROGRAM=<folder of SCCV> OUT=<new folder> python3 -B test_rules.py
"""
import hashlib, os, unittest, uuid
import checker, verify
from pg import Pg, Refused
from plug import SHARED, Lab, sha, values
from shared import NotPlain, read_shared, write_shared

LAB = Lab(os.environ["PROGRAM"], os.environ["OUT"])


def setUpModule():
    LAB.__enter__()
    unittest.addModuleCleanup(LAB.__exit__)
    LAB.first_book()


class Rules(unittest.TestCase):
    """One shop with sales A and B in the line, in a database of its own."""

    def setUp(self):
        self.db = "t_" + uuid.uuid4().hex[:12]
        LAB.root.run(f"create database {self.db} template plug_rules")
        self.admin, self.runner, self.eyes = Pg(self.db), Pg(self.db, "machine"), Pg(self.db, "checker")
        for s in (self.admin, self.runner, self.eyes):
            self.addCleanup(s.close)
        self.shop, self.seats, self.sales = str(uuid.uuid4()), [], {}
        self.admin.run(f"insert into shops (id) values ('{self.shop}')")
        self.admin.run(f"insert into copies (shop_id, rev, sha, object) values ('{self.shop}', 0, '{'a' * 64}', 'first.book')")
        for n, who in enumerate("AB"):
            self.sales[who] = {"id": str(uuid.uuid4()), "kind": "add", "values": values(n, who)}
            self.tap(who)

    def tap(self, who, **change):
        return self.admin.call("add_job", self.shop, self.sales[who]["id"], {**self.sales[who], **change})

    def new_machine(self):
        secret = uuid.uuid4().hex
        seat = self.admin.one(f"select reserve_machine('{self.shop}', '\\x{hashlib.sha256(secret.encode()).hexdigest()}')")
        self.seats.append((seat["reservation"], (self.shop, seat["fence"], secret)))
        return self.seats[-1][1]

    def lose(self, n=-1):
        return self.admin.call("machine_lost", self.seats[n][0])["counted"]

    def row(self, who):
        return self.admin.one(f"select to_jsonb(j) from jobs j where id = '{self.sales[who]['id']}'")

    def head(self):
        return self.admin.one("select to_jsonb(head_rev) from shops")

    def check(self, key, job, copy="b" * 64, **change):
        v = job["request"]["values"]
        result = {"rowKey": "25", "asked": v, "found": v, "askedBytes": {}, "foundBytes": {}, "rowsBefore": 22, "rowsAfter": 23}
        row = {"parentRev": job["parentRev"], "parentSha": job["parentSha"], "sha": copy, "object": f"{job['job']}-{key[1]}-{job['attempt']}.book", "ok": True,
               "requestHash": self.admin.one(f"select to_jsonb(body_hash) from jobs where id = '{job['job']}'"), "mapVersion": 1, "result": result, "evidence": {}, **change}
        return self.eyes.call("write_check", self.shop, job["job"], key[1], job["attempt"], row)

    def publish(self, key, job, copy="b" * 64, **change):
        draft = {"jobId": job["job"], "sha": copy, "parentRev": job["parentRev"], "screenRowKey": "25", "screenReadback": job["request"]["values"], **change}
        return self.runner.call("publish", *key, job["job"], job["attempt"], job["parentRev"], copy, draft)

    def ready_to_publish(self, copy="b" * 64, **change):
        key = self.new_machine() if not self.seats else self.seats[-1][1]
        job = self.runner.call("claim_next", *key)
        self.runner.call("start_checking", *key, job["job"], job["attempt"])
        self.check(key, job, copy, **change)
        return key, job

    def refuses(self, why, call, *args, **more):
        with self.assertRaises(Refused) as e:
            call(*args, **more)
        self.assertIn(why, str(e.exception))

    def test_the_same_tap_is_the_same_job(self):
        self.assertEqual(self.tap("A")["stateVersion"], 1)
        self.refuses("another request", self.tap, "A", values=values(9, "A"))
        self.assertEqual(self.admin.one("select to_jsonb(count(*)) from jobs"), 2)

    def test_a_good_save_moves_everything_once(self):
        key, job = self.ready_to_publish()
        first = self.publish(key, job)
        self.assertEqual((first["state"], first["receipt"]["rev"], self.head()), ("saved", 1, 1))
        self.assertEqual(self.publish(key, job), first)  # asked twice, it answers and does nothing
        self.assertEqual(self.head(), 1)
        self.assertEqual(self.runner.call("claim_next", *key)["job"], self.sales["B"]["id"])

    def test_publish_refuses_what_was_not_checked(self):
        key = self.new_machine()
        job = self.runner.call("claim_next", *key)
        self.refuses("this job is typing", self.publish, key, job)
        self.runner.call("start_checking", *key, job["job"], 1)
        self.refuses("no matching check", self.publish, key, job)
        self.check(key, job, ok=False)
        self.refuses("no matching check", self.publish, key, job)
        self.assertFalse(self.check(key, job))  # a verdict is written once
        self.assertEqual(self.head(), 0)

    def test_publish_refuses_another_file_screen_or_parent(self):
        key, job = self.ready_to_publish()
        self.refuses("no matching check", self.publish, key, job, copy="c" * 64)
        self.refuses("do not agree", self.publish, key, job, screenReadback={**job["request"]["values"], "city": "OTHER"})
        self.refuses("do not agree", self.publish, key, job, screenRowKey="24")
        self.refuses("the book moved", self.publish, key, {**job, "parentRev": 1})
        self.assertEqual((self.head(), self.row("A")["state"]), (0, "checking"))

    def test_a_new_machine_takes_the_job_and_the_check_but_must_check_again(self):
        old, job = self.ready_to_publish()
        self.assertTrue(self.lose())
        # Its number is still the newest one here. It is refused because it was reported as stopped.
        self.refuses("old fence", self.publish, old, job)
        new = self.new_machine()
        again = self.runner.call("claim_next", *new)
        self.assertEqual((again["job"], again["attempt"], again["check"]["object"]), (job["job"], 2, f"{job['job']}-1-1.book"))
        self.refuses("no matching check", self.publish, new, again)
        self.refuses("old fence", self.publish, old, job)
        self.check(new, again)
        self.assertEqual(self.publish(new, again)["state"], "saved")

    def test_two_callers_get_one_machine_and_a_wrong_book_is_not_ready(self):
        key = self.new_machine()
        self.assertFalse(self.admin.one(f"select reserve_machine('{self.shop}', '\\x00')")["mustStart"])
        self.refuses("wrong book", self.runner.call, "machine_ready", *key, 0, "f" * 64)
        self.refuses("old fence", self.runner.call, "read_head", *key[:2], "a guess", None)

    def test_a_loss_counts_once_and_a_late_report_changes_nothing(self):
        self.runner.call("claim_next", *self.new_machine())
        self.assertTrue(self.lose())
        self.assertFalse(self.lose())
        self.runner.call("claim_next", *self.new_machine())
        self.assertFalse(self.lose(0))
        self.assertEqual((self.row("A")["interruptions"], self.row("A")["state"], self.row("A")["attempt"]), (1, "typing", 2))

    def test_the_third_loss_sets_the_job_aside_even_with_a_good_check(self):
        for n in range(3):
            key = self.new_machine()
            job = self.runner.call("claim_next", *key)
            if n == 2:
                self.runner.call("start_checking", *key, job["job"], job["attempt"])
                self.check(key, job)
            self.lose()
        self.assertEqual((self.row("A")["state"], self.row("A")["job_failures"]), ("set_aside", 0))
        self.assertEqual(self.runner.call("claim_next", *self.new_machine())["job"], self.sales["B"]["id"])

    def test_two_job_failures_set_it_aside_and_break_the_row_of_losses(self):
        self.runner.call("claim_next", *self.new_machine())
        self.lose()
        key = self.new_machine()
        for n, state in ((2, "waiting"), (3, "set_aside")):
            job = self.runner.call("claim_next", *key)
            self.assertEqual(job["attempt"], n)
            self.assertEqual(self.runner.call("report_failure", *key, job["job"], n, "job", "it hung")["state"], state)
            self.runner.call("report_failure", *key, job["job"], n, "job", "it hung")  # the reply was lost: the same try counts once
        self.assertEqual((self.row("A")["interruptions"], self.row("A")["job_failures"]), (0, 2))

    def test_unsure_frees_the_line_and_a_pause_stops_only_new_work(self):
        key = self.new_machine()
        job = self.runner.call("claim_next", *key)
        self.admin.run("update shops set paused_reason = 'lunch'")
        self.assertEqual(self.runner.call("claim_next", *key)["job"], job["job"])  # work already begun goes on
        self.assertEqual(self.runner.call("give_up", *key, job["job"], 2, "unsure", "no answer")["state"], "unsure")
        self.assertIsNone(self.runner.call("claim_next", *key))
        self.admin.run("update shops set paused_reason = null")
        self.assertEqual(self.runner.call("claim_next", *key)["job"], self.sales["B"]["id"])

    def test_each_side_has_only_its_own_functions(self):
        key, job = self.ready_to_publish()
        self.refuses("permission denied", self.runner.run, "select * from jobs")
        self.refuses("permission denied", self.runner.run, "update shops set head_rev = 9")
        self.refuses("permission denied", self.runner.call, "write_check", self.shop, job["job"], key[1], 1, {})
        self.refuses("permission denied", self.eyes.call, "publish", *key, job["job"], 1, 0, "b" * 64, {})


    def test_a_planted_link_is_never_followed(self):
        """What a hostile container could leave in the store: a link, under the name of a whole copy."""
        key = self.new_machine()
        job = self.runner.call("claim_next", *key)
        self.runner.call("start_checking", *key, job["job"], 1)
        shop = LAB.out / f"planted-{uuid.uuid4().hex[:6]}"
        (shop / "store").mkdir(parents=True)
        (shop / "store/first.book").write_bytes(LAB.book)
        ours = shop / "ours.txt"
        ours.write_text("a file of the host")
        name = f"{job['job']}-1-1.book"
        link, pipe = shop / "store" / name, shop / "store/pipe.book"
        link.symlink_to(ours)
        os.mkfifo(pipe)
        for planted in (link, pipe, shop / "store"):
            with self.assertRaises(NotPlain):
                read_shared(planted)
        with self.assertRaises(NotPlain):
            write_shared(link, b"gone")
        self.assertEqual(ours.read_text(), "a file of the host")
        self.assertEqual(read_shared(shop / "store/first.book"), LAB.book)  # a plain file is read as before
        checker.look(self.eyes, self.shop, shop / "store", {"job": job["job"], "fence": 1, "attempt": 1, "object": name, "sha": "b" * 64, "evidence": {}})
        check = self.runner.call("read_head", *key, job["job"])["check"]
        self.assertEqual((check["ok"], check["result"]["why"]), (False, [f"{name} is not a plain file"]))

    def test_a_container_never_sees_our_logs(self):
        folder = LAB.out / f"seen-{uuid.uuid4().hex[:6]}"
        for part in (*SHARED, "host"):
            (folder / part).mkdir(parents=True)
        line = LAB.container("plug-x", folder, "none")
        seen = [line[i + 1] for i, x in enumerate(line) if x == "-v" and str(folder) in line[i + 1]]
        self.assertEqual(seen, [f"{folder}/store:/round/store", f"{folder}/asks:/round/asks", f"{folder}/phone:/round/phone", f"{folder}/signal:/round/signal:ro"])


class Readers(unittest.TestCase):
    """Books made wrong on purpose. The product's checker and the independent look must both see it."""

    def setUp(self):
        self.first = verify.read_copy(LAB.book, sha(LAB.book))
        self.values = values(1, "A")

    def add(self, book, rows):
        data = book[verify.DATA]
        old, columns = verify.records(data)
        body = b"".join(verify.expected(v, columns, len(old[0]), code) for v, code in rows)
        count = (len(old) + len(rows)).to_bytes(4, "little")
        return {**book, verify.DATA: data[:4] + count + data[8:-1] + body + b"\x1a"}

    def checker(self, book, cut=False):
        raw = b"".join(len(x).to_bytes(8, "little") + x for n in sorted(book) for x in (n.encode(), book[n]))
        path = LAB.out / f"{uuid.uuid4()}.book"
        path.write_bytes(raw[: len(raw) // 2] if cut else raw)
        question = {"parentSha": sha(LAB.book), "sha": sha(path.read_bytes()), "values": self.values, "columns": verify.COLUMNS}
        return checker.compare(LAB.out / "base/store/first.book", path, question)

    def look(self, book):
        times, problems = verify.look(self.first, book, {"A": self.values})
        return times["A"], [p for p in problems if "index" not in p]

    def test_one_good_record(self):
        book = self.add(self.first, [(self.values, b"   25")])
        self.assertTrue(self.checker(book)["ok"], self.checker(book))
        self.assertEqual(self.look(book), (1, []))
        # The record is there but the index does not know it: the old program would not find it.
        self.assertTrue(any("index" in p for p in verify.look(self.first, book, {"A": self.values})[1]))

    def test_nothing_and_twice(self):
        self.assertFalse(self.checker(self.first)["ok"])
        self.assertEqual(self.look(self.first)[0], 0)
        twice = self.add(self.first, [(self.values, b"   25"), (self.values, b"   26")])
        self.assertIn("2 rows added", " ".join(self.checker(twice)["why"]))
        self.assertEqual(self.look(twice)[0], 2)

    def test_an_old_record_changed(self):
        book = self.add(self.first, [(self.values, b"   25")])
        data = bytearray(book[verify.DATA])
        data[418 + 178 * 3 + 60] ^= 1
        book[verify.DATA] = bytes(data)
        self.assertIn("1 changed", " ".join(self.checker(book)["why"]))
        self.assertIn("an old record is not byte for byte the same", self.look(book)[1])

    def test_another_file_changed_or_came(self):
        good = self.add(self.first, [(self.values, b"   25")])
        for book in ({**good, "CVBFORNE.DBF": good["CVBFORNE.DBF"] + b"x"}, {**good, "NEW.DBF": b"x"}):
            self.assertFalse(self.checker(book)["ok"])
            self.assertTrue(self.look(book)[1])

    def test_half_a_copy_is_no_copy(self):
        book = self.add(self.first, [(self.values, b"   25")])
        self.assertIn("the copy ends inside a file", self.checker(book, cut=True)["why"])


if __name__ == "__main__":
    unittest.main()
