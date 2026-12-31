"""What may never be written down, and whose answer an answer is. python3 learn/test_private.py

It needs no old program and no container: the two other sides are played by small stand-ins.
"""
import concurrent.futures, json, os, pathlib, pty, subprocess, sys, tempfile, types, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import learn, one, texts

SECRET = "hunter2x"

# Answers with what it was asked, a little late, so that two callers without a lock meet.
ECHO = """
import sys, json, time
for line in sys.stdin:
    a = json.loads(line); time.sleep(0.001)
    print(json.dumps({"id": a["id"] + %d, "got": {"value": a["value"]}}), flush=True)
"""


class Stand:
    """Plays the Rust side."""

    def __call__(self, op, **ask):
        if op == "look":
            return dict(lines=ask["frame"]["lines"], keys=[], asks=None)
        if op == "old":
            return dict(old=[False for _ in ask["texts"]])
        if op == "question":
            return dict(ask=None)
        raise AssertionError(op)


def copy(lines, texts):
    c = one.Copy.__new__(one.Copy)
    c.s = types.SimpleNamespace(home="", table="cp437", texts=texts, told=[], byte=ord, quiet=0)
    c.brain, c.f, c.form, c.ours, c.idle, c.typed, c.keys, c.steps, c.t0 = Stand(), dict(lines=lines, cells="", cursor=[0, 0]), None, {}, set(), [], [], [], 0
    c.log, c.sent = [], []
    c.note = lambda what, **more: c.log.append(dict(what=what, **more))
    c._gate = lambda *_: None
    c.still = lambda *_, **__: c.f
    c.look = lambda before=None: dict(lines=lines, here=[0, 0, 20], keys=[], asks=None)

    def hands(do, **more):
        c.sent.append(more)
        return dict(typed=len(more.get("letters", "x")), silent=[])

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

    def file(self, text, mode=0o600):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        f = pathlib.Path(t.name) / "texts"
        f.write_text(text, "utf8")
        f.chmod(mode)
        return f

    ROWS = dict(start=["Enter", "ask"], menu=["=3"], show=[])

    def test_a_text_comes_from_a_file(self):
        got = texts.fill(self.ROWS, self.file(f"start-2={SECRET}= \n"))
        self.assertEqual(got, dict(start=["Enter", f"={SECRET}= "], menu=["=3"], show=[]))

    def test_a_text_comes_from_the_terminal(self):
        asked = []
        got = texts.fill(self.ROWS, None, lambda name: asked.append(name) or SECRET)
        self.assertEqual((got["start"], asked), (["Enter", f"={SECRET}"], ["start-2"]))

    def test_a_bad_file_is_refused_and_no_text_is_said(self):
        link = self.file("x").parent / "link"
        link.symlink_to(self.file(f"start-2={SECRET}"))
        for f in (self.file(f"start-2={SECRET}", 0o644), self.file(f"start-2={SECRET}", 0o620), link, self.file(SECRET), self.file("start-2="), self.file(f"start-2={SECRET}\nstart-2={SECRET}"),
                  self.file(f"start-2={SECRET}\nmenu-1={SECRET}"), self.file(""), link.parent / "missing", link.parent):
            with self.assertRaises(one.NotLearned) as e:
                texts.fill(self.ROWS, f)
            self.assertNotIn(SECRET, str(e.exception))

    def test_the_terminal_shows_nothing_of_the_text(self):
        """A real terminal, played by this test."""
        run = "import sys; sys.path.insert(0, sys.argv[1]); import texts; print('LENGTH', len(texts.fill(dict(start=['ask']))['start'][0]))"
        pid, tty = pty.fork()
        if not pid:
            os.execv(sys.executable, [sys.executable, "-B", "-c", run, str(pathlib.Path(texts.__file__).parent)])
        seen = b""
        while b"does not show" not in seen:
            seen += os.read(tty, 1000)
        os.write(tty, SECRET.encode() + b"\n")
        try:
            while part := os.read(tty, 1000):
                seen += part
        except OSError:  # Linux says it like this when the other side has ended
            pass
        os.waitpid(pid, 0)
        os.close(tty)
        self.assertIn(f"LENGTH {len(SECRET) + 1}".encode(), seen)
        self.assertNotIn(SECRET.encode(), seen)

    def test_without_a_terminal_and_a_file_it_stops(self):
        run = "import sys; sys.path.insert(0, sys.argv[1]); import texts; texts.fill(dict(start=['ask']))"
        p = subprocess.run([sys.executable, "-B", "-c", run, str(pathlib.Path(texts.__file__).parent)], input=SECRET, capture_output=True, text=True, start_new_session=True, timeout=20)
        self.assertIn("start-1 is not given", p.stderr)
        self.assertNotIn(SECRET, p.stdout + p.stderr)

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
            k.log.flush()
            fail = one.NotLearned("x")
            written = json.dumps([k.report(None, fail), made, k.menu_steps, k.start_steps]) + (top / "learn.log").read_text()
            self.assertNotIn(SECRET, written)
            self.assertNotIn('"=k"', written)
            self.assertNotIn('"=9"', written)
            self.assertIn("{start-1}", written)

    BUILT = dict(map=dict(startKeys=[dict(press=dict(text="{start-1}"))], expectTitle=dict(text="Customers")), form=dict(name="Customers", fields=[dict(label="Name", hint=None)]))

    def test_a_given_text_like_a_property_name_changes_nothing(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            self.learner(top, start=["=press"], menu=["=label"])
            shas = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}
            learn.write_tested(top, self.BUILT, shas)
            for n, sha in shas.items():
                self.assertEqual(learn.digest(json.loads((top / f"{n}.json").read_text("utf8"))), sha)
                self.assertEqual(json.loads((top / f"{n}.json").read_text("utf8")), self.BUILT[n])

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

    def test_a_letter_outside_the_table_is_not_repeated(self):
        with tempfile.TemporaryDirectory() as t, self.assertRaises(SystemExit) as e:
            self.learner(pathlib.Path(t).resolve(), start=["=p\u0141ss"])
        self.assertNotIn("\u0141", str(e.exception))


class Lost(unittest.TestCase):
    """A program that still draws takes the cursor away while a given text goes in."""

    def typed(self, back):
        c = copy([""], {"start-1": "ABCD"})
        got = []

        def type_one(at, text, ours=True):
            got.append(text[: 2 if text == "BCD" else None])
            c.f = dict(c.f, cursor=[0, 3] if back else [5, 0])
            return dict(typed=len(got[-1]), silent=[])

        c.type = type_one
        c.go(["={start-1}"])
        return "".join(got)

    def test_the_rest_goes_in_when_the_cursor_is_back(self):
        self.assertEqual(self.typed(True), "ABCD")

    def test_nothing_more_goes_in_when_it_is_somewhere_else(self):
        self.assertEqual(self.typed(False), "ABC")


class Questions(unittest.TestCase):
    def test_what_we_typed_is_no_part_of_a_question(self):
        c = copy(["Save Sample Olive now (Y/N)"], {})
        c.typed = ["Sample Olive"]
        self.assertEqual(c.asked_words(dict(row=0)), "Save")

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
