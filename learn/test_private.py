"""What may never be written down, and whose answer an answer is. python3 learn/test_private.py

It needs no old program and no container: the two other sides are played by small stand-ins.
"""
import concurrent.futures, json, pathlib, sys, tempfile, types, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import learn, one

SECRET = "hunter2x"

# Answers with what it was asked, a little late, so that two callers without a lock meet.
ECHO = """
import sys, json, time
for line in sys.stdin:
    a = json.loads(line); time.sleep(0.001)
    print(json.dumps({"id": a["id"] + %d, "got": {"value": a["value"]}}), flush=True)
"""


class Stand:
    """Plays the Rust side: `hidden` texts and the value of one old record are not fixed."""

    OLD = ["Ana Silva"]

    def __call__(self, op, **ask):
        if op == "look":
            return dict(lines=ask["frame"]["lines"], keys=[], asks=None)
        if op == "fixed":
            def cut(t):
                left = t
                for v in [*ask["hidden"], *self.OLD]:
                    left = left.replace(v, "")
                return dict(fixed=left.strip() if len(left.strip()) >= 5 else None, hides=left != t)
            return dict(texts=[cut(t) for t in ask["texts"]])
        if op == "holds":
            return dict(holds=[any(v.lower() in t.lower() for v in ask["secrets"] if len(v) > 1) for t in ask["texts"]])
        if op == "old":
            return dict(old=[any(v in t for v in self.OLD) for t in ask["texts"]])
        if op == "question":
            return dict(ask=None)
        raise AssertionError(op)


def copy(lines, texts):
    c = one.Copy.__new__(one.Copy)
    c.s = types.SimpleNamespace(home="", table="cp437", texts=texts, told=[], used=set(), own=[], byte=ord, quiet=0)
    c.brain, c.f, c.form, c.ours, c.idle, c.typed, c.keys, c.steps, c.t0, c.own = Stand(), dict(lines=lines, cells="", cursor=[0, 0]), None, {}, set(), [], [], [], 0, []
    c.log, c.sent = [], []
    c.note = lambda what, **more: c.log.append(dict(what=what, **more))
    c._gate = lambda *_: None
    c.still = lambda *_, **__: c.f
    c.look = lambda before=None: dict(lines=lines, here=[0, 0, 20], keys=[], asks=None)

    def hands(do, **more):
        c.sent.append(more)
        return dict(typed=1, silent=[])

    c.hands = hands
    return c


class Texts(unittest.TestCase):
    def test_a_given_text_is_a_placeholder_from_the_first_line(self):
        texts = {}
        self.assertEqual(one.placeholders("start", ["Enter", f"={SECRET}"], texts), ["Enter", "={start-2}"])
        self.assertEqual(texts, {"start-2": SECRET})

    def test_the_real_text_goes_to_the_program_and_not_into_the_log(self):
        c = copy(["Password"], {"start-1": SECRET})
        c.go(["={start-1}"])
        self.assertEqual("".join(chr(b) for s in c.sent for b in s["letters"]), SECRET)
        self.assertNotIn(SECRET[1:], json.dumps([c.log, c.keys, [s[0] for s in c.steps]]), "the first letter goes in alone, so the rest counts too")
        c = copy(["Password"], {"start-1": "7"})
        c.go(["={start-1}"])
        self.assertEqual(c.sent, [dict(byte=ord("7"))])
        self.assertNotIn('"7"', json.dumps([c.log, c.keys]))

    def test_a_missing_text_stops(self):
        with self.assertRaises(one.Stuck):
            copy([""], {}).go(["={start-1}"])

    def learner(self, top, **keys):
        (top / "given").mkdir()
        (top / "given/A.DBF").write_bytes(b"x")
        a = types.SimpleNamespace(work=top, folder=top / "given", run="A.EXE", letters=437, conf=[], answer=[], quiet=0, id="a", form="f", name=None, language="en", fixes=None, layout=None,
                                  **{**dict(start=[], menu=[], show=[]), **keys})
        real, learn.Brain = learn.Brain, Stand
        try:
            k = learn.Learner(a)
            self.addCleanup(k.log.close)
            return k
        finally:
            learn.Brain = real

    def test_map_report_and_log_hold_no_given_text(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            k = self.learner(top, start=[f"={SECRET}", "=k"], menu=["=3"], show=["=9"])
            first, menu = dict(lines=["Password"]), dict(lines=[f"Welcome {SECRET}", "3. Items"])
            k.steps_seen = [("={start-1}", first), ("={start-2}", first), ("={menu-1}", menu), (None, menu)]
            k.trail, k.w = [dict(kind="box", at=(1, 2, 3))], types.SimpleNamespace(known={}, broke={})
            k.draft_keys()
            made = [s["press"] for s in k.start_steps + k.menu_steps]
            self.assertEqual(made, [{"text": "{start-1}"}, {"text": "{start-2}"}, {"text": "3"}])
            k.say(f"stopped at {SECRET}")
            k.say("wait for {start-1}")
            k.log.flush()
            fail = one.NotLearned(f"the program shows {SECRET}")
            written = json.dumps([k.report(None, fail), made, k.menu_steps, k.start_steps]) + (top / "learn.log").read_text()
            self.assertNotIn(SECRET, written)
            self.assertNotIn('"=k"', written)
            self.assertNotIn('"=9"', written)
            self.assertIn("{start-1}", written)

    def test_a_log_line_with_a_given_text_is_left_out_as_a_whole(self):
        with tempfile.TemporaryDirectory() as t:
            k = self.learner(pathlib.Path(t).resolve(), start=[f"={SECRET}"])
            k.borrowed.add("C-0042")
            for text in (f"a {SECRET.upper()} b", "client c-0042"):
                self.assertTrue(k.safe(text).startswith("(left out"), text)
            self.assertEqual(k.safe("wait for {start-1}"), "wait for {start-1}")

    BUILT = dict(map=dict(boxes=[dict(key="name", column="NAME")], startKeys=[dict(press=dict(text="{start-1}"))], sideChanges=[], expectTitle=dict(row=1, col=2, text="Customers")),
                 form=dict(name="Customers", fields=[dict(label="Name", hint=None)]))

    def test_a_given_text_like_a_property_name_changes_nothing(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            k = self.learner(top, start=["=press"], menu=["=label"])
            k.check_free(self.BUILT)
            shas = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}
            learn.write_tested(top, self.BUILT, shas)
            for n, sha in shas.items():
                self.assertEqual(learn.digest(json.loads((top / f"{n}.json").read_text("utf8"))), sha)
                self.assertEqual(json.loads((top / f"{n}.json").read_text("utf8")), self.BUILT[n])
            self.assertEqual(k.safe(dict(press="x", label=["y"])), dict(press="x", label=["y"]))

    def test_quotes_and_letters_outside_ascii_are_written_as_they_are(self):
        built = dict(map=dict(t='a "b" \\ c'), form=dict(t="Jo\u00e3o \u0141"))
        with tempfile.TemporaryDirectory() as t:
            learn.write_tested(pathlib.Path(t), built, {n: learn.digest(built[n]) for n in built})
            self.assertEqual({n: json.loads((pathlib.Path(t) / f"{n}.json").read_text("utf8")) for n in built}, built)

    def test_a_map_that_changed_after_the_test_is_not_written(self):
        with tempfile.TemporaryDirectory() as t:
            shas = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}
            other = dict(self.BUILT, map=dict(self.BUILT["map"], keyColumn="X"))
            real, wrote = pathlib.Path.write_text, []
            pathlib.Path.write_text = lambda p, text, *more: wrote.append(p) or real(p, text, *more)
            try:
                with self.assertRaises(one.NotLearned):
                    learn.write_tested(pathlib.Path(t), other, shas)
            finally:
                pathlib.Path.write_text = real
            self.assertEqual((wrote, list(pathlib.Path(t).iterdir())), ([], []), "not even for a moment")

    def test_a_file_that_is_not_what_was_tested_goes_away(self):
        with tempfile.TemporaryDirectory() as t:
            shas, real = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}, pathlib.Path.write_text
            pathlib.Path.write_text = lambda p, text, *more: real(p, text.replace("Customers", "Customer"), *more)
            try:
                with self.assertRaises(one.NotLearned):
                    learn.write_tested(pathlib.Path(t), self.BUILT, shas)
            finally:
                pathlib.Path.write_text = real
            self.assertEqual(list(pathlib.Path(t).iterdir()), [])

    def test_a_secret_in_a_free_text_is_not_published(self):
        with tempfile.TemporaryDirectory() as t:
            k = self.learner(pathlib.Path(t).resolve(), start=["=customers"])
            with self.assertRaises(one.NotLearned) as e:
                k.check_free(self.BUILT)
            self.assertNotIn("customers", str(e.exception).lower())
        with tempfile.TemporaryDirectory() as t:
            k = self.learner(pathlib.Path(t).resolve())
            new = dict(self.BUILT, map=dict(self.BUILT["map"], sideChanges=[dict(file="Ana Silva.TXT", note="")]))
            with self.assertRaises(one.NotLearned):
                k.check_free(new)

    def test_a_stored_value_that_is_not_ours_is_only_counted(self):
        with tempfile.TemporaryDirectory() as t:
            k = self.learner(pathlib.Path(t).resolve())
            k.w = types.SimpleNamespace(known={}, broke={})
            k.tries = [dict(part="test", checked=False, why="x", made=dict(keys=3, changes=[["ANA.TXT", 1], ["A.DBF", 2]]), said=dict(differences=[dict(field="f", typed="Sample", stored="Ana Silva", kind="wrong")]))]
            r = json.dumps(k.report(None, one.NotLearned("x")))
            self.assertNotIn("Ana", r)
            self.assertNotIn("ANA", r)
            self.assertIn("A.DBF", r)

    def test_a_letter_outside_the_table_is_not_repeated(self):
        with tempfile.TemporaryDirectory() as t, self.assertRaises(SystemExit) as e:
            self.learner(pathlib.Path(t).resolve(), start=["=p\u0141ss"])
        self.assertNotIn("\u0141", str(e.exception))


class Questions(unittest.TestCase):
    def test_a_value_of_a_record_is_cut_from_a_question(self):
        self.assertEqual(copy(["Change the record of Ana Silva (Y/N)"], {}).asked_words(dict(row=0)), "Change the record of")

    def test_nothing_fixed_is_left(self):
        with self.assertRaises(one.NotLearned):
            copy(["Ana Silva (Y/N)"], {}).asked_words(dict(row=0))

    def test_a_person_is_not_shown_a_value_of_a_record(self):
        with self.assertRaises(one.NotLearned):
            copy([""], {}).ask_person(dict(text="Change Ana Silva / Are you sure"), ["Y", "N"])


class Answers(unittest.TestCase):
    def brain(self, wrong=0):
        real = one.subprocess.Popen
        one.subprocess.Popen = lambda _, **more: real([sys.executable, "-c", ECHO % wrong], **more)
        try:
            return one.Brain()
        finally:
            one.subprocess.Popen = real

    def test_two_callers_get_their_own_answers(self):
        b = self.brain()
        try:
            with concurrent.futures.ThreadPoolExecutor(8) as pool:
                got = list(pool.map(lambda n: b("x", value=n)["value"], range(400)))
            self.assertEqual(got, list(range(400)))
        finally:
            b.p.kill()
            b.p.wait()

    def test_an_answer_to_another_question_is_refused(self):
        b = self.brain(wrong=1)
        with self.assertRaises(RuntimeError):
            b("x", value=1)
        b.p.wait(5)


if __name__ == "__main__":
    unittest.main()
