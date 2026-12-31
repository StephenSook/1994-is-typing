"""What may never be written down, and whose answer an answer is. python3 learn/test_private.py

It needs no old program and no container: the two other sides are played by small stand-ins.
"""
import concurrent.futures, contextlib, io, json, os, pathlib, pty, subprocess, sys, tempfile, types, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import ask, learn, one, texts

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
    c.brain, c.f, c.form, c.ours, c.idle, c.typed, c.keys, c.steps, c.t0 = Stand(), dict(lines=lines, cells="", cursor=[0, 0], print="p", rows=25), None, {}, set(), [], [], [], 0
    c.log, c.sent, c.clock = [], [], []
    c.note = lambda what, **more: c.log.append(dict(what=what, **more))
    c._gate = lambda *_, **__: None
    c.still = lambda *_, **__: c.f
    c.look = lambda before=None: dict(lines=lines, here=[0, 0, 20], keys=[], asks=None)

    def hands(do, **more):
        c.sent.append(more)
        return dict(typed=len(more.get("letters", "x")), silent=[])

    c.raw = lambda at: b""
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
        self.assertEqual(c.sent, [dict(byte=ord("7"), seen="p")])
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
        a = types.SimpleNamespace(work=top, folder=top / "given", run="A.EXE", letters=437, conf=[], quiet=0, id="a", form="f", name=None, language="en", fixes=None, layout=None,
                                  **{**dict(start=[], menu=[], show=[], answer=[]), **keys})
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
            k.split = 2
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
        got, looks = [], []

        def hands(do, letters=b"", **_):
            some = letters[: 2 if len(letters) > 1 else None]
            got.extend(some)
            return dict(typed=len(some), silent=[])

        def gate(press, name, text=None):
            if text and "first" in text:
                looks.append(1)
                if not back or len(looks) == 2:  # gone for ever, or only for one look
                    raise one.Unproven("the cursor is somewhere else")

        c.hands, c._gate = hands, gate
        try:
            c.go(["={start-1}"])
        except one.Unproven:
            got.append(ord("!"))
        return bytes(got).decode()

    def test_the_rest_goes_in_when_the_cursor_is_back(self):
        self.assertEqual(self.typed(True), "ABCD")

    def test_nothing_more_goes_in_when_it_is_somewhere_else(self):
        self.assertEqual(self.typed(False), "A!")


class Gate(unittest.TestCase):
    """Every key asks the gate, and it goes in only on the screen that the gate saw."""

    def copy(self, say, moved=()):
        c = copy([""], {})
        del c._gate
        moved, c.hears = list(moved), []

        def brain(op, press=None, text=None, form=None, **_):
            if op == "may":
                c.hears.append(("may", press, text))
                no = say(press, text)
                return dict(refused=no and dict(kind=no, why="no"), idle=[])
            return dict(lines=[""], here=[0, 0, 9], asks=None, answers=[], keys=[])

        def hands(do, **more):
            if do == "still":
                return dict(c.f)
            c.hears.append((do, more.get("letters", more.get("name"))))
            return dict(moved=True) if moved and moved.pop(0) else dict(typed=len(more.get("letters", "")), silent=[])

        c.brain, c.hands, c.around = brain, hands, lambda: {}
        c.still = lambda *_, **__: setattr(c, "f", dict(c.f)) or c.f
        return c

    def sent(self, c):
        return [x for x in c.hears if x[0] != "may"]

    def test_nothing_goes_in_when_the_place_is_not_proven(self):
        for no, error in (("ended", one.Ended), ("unknown", one.Unproven), ("danger", one.Danger)):
            c = self.copy(lambda *_: no)
            for act in (lambda: c.type([0, 0, 9], "ABC"), lambda: c.press("Enter"), lambda: c.command("Y"), lambda: c.clear([0, 0, 9])):
                try:
                    act()
                except (one.Stuck, one.Danger) as e:
                    self.assertIsInstance(e, error)
            self.assertEqual(self.sent(c), [], no)

    def test_the_first_letter_goes_in_alone_and_the_rest_after_a_look(self):
        c = self.copy(lambda *_: None)
        c.type([0, 0, 9], "ABC")
        self.assertEqual([h[0] for h in c.hears], ["may", "type", "may", "type"])
        self.assertEqual(self.sent(c), [("type", [65]), ("type", [66, 67])])
        self.assertIn("first", c.hears[2][2])

    def test_the_rest_stays_out_when_the_first_letter_did_something_else(self):
        c = self.copy(lambda press, text: "unknown" if text and "first" in text else None)
        with self.assertRaises(one.Unproven):
            c.type([0, 0, 9], "ABC")
        self.assertEqual(self.sent(c), [("type", [65])])
        c = self.copy(lambda press, text: "nothing" if text and "first" in text else None)
        self.assertEqual(c.type([0, 0, 9], "ABC")["typed"], 1)
        self.assertEqual(self.sent(c), [("type", [65])], "a letter that did nothing is not followed by others")

    def test_words_in_a_place_need_a_cursor_that_walks(self):
        c = self.copy(lambda press, text: "walk" if text and "walked" not in text else None)
        c.type([0, 0, 9], "A")
        self.assertEqual(self.sent(c), [("key", "Right"), ("key", "Left"), ("type", [65])])
        c = self.copy(lambda press, text: "walk" if text else None)
        with self.assertRaises(one.Unproven):
            c.type([0, 0, 9], "A")
        self.assertEqual(self.sent(c), [("key", "Right"), ("key", "Left")])

    def test_a_box_is_emptied_only_while_it_is_proven(self):
        c = self.copy(lambda press, text: "unknown" if text else None)
        with self.assertRaises(one.Unproven):
            c.clear([0, 0, 9])
        self.assertEqual(self.sent(c), [])

    def test_another_screen_means_another_look(self):
        c = self.copy(lambda *_: None, moved=[True, False])
        c.press("Enter")
        self.assertEqual([h[0] for h in c.hears], ["may", "key", "may", "key"])
        c = self.copy(lambda *_: None, moved=[True] * 99)
        with self.assertRaises(one.Stuck):
            c.type([0, 0, 9], "ABC")


class Ends(unittest.TestCase):
    """Which ending is taken. The old program is played by a function of the keys."""

    def learner(self, rows):
        k = learn.Learner.__new__(learn.Learner)
        k.s, k.answers, k.end, k.tail, k.form = types.SimpleNamespace(table="cp437", home="", idle=[]), dict(save=None), "saved", [], None
        k.w, k.boxes, k.tried, k.said_lines = types.SimpleNamespace(over=None), [dict(key="a")], [], []
        k.record, k.say = (lambda *_: dict(a="x")), k.said_lines.append
        k.brain = lambda op, **_: dict(keys=[])
        k.each, k.shorten = (lambda jobs: [f(*rest) for f, *rest in jobs]), lambda: None

        def try_ending(self_one, values):
            name, end, after, leave = self_one
            keys = [s["press"]["key"] for s in end + leave]
            k.tried.append(keys)
            n = rows(keys)
            return dict(name=name, one=self_one, landed=dict(found=dict(a=["A"])) if n == 1 else None, rows=n, stop=None, open=None)

        k.try_ending = try_ending
        return k

    def test_the_last_box_itself_can_save(self):
        k = self.learner(lambda keys: 1)
        k.find_end()
        self.assertEqual(k.good["name"], "Enter in the last box")

    def test_a_key_that_makes_a_second_row_is_cut(self):
        k = self.learner(lambda keys: 1 if keys == ["F2"] else 2 if keys[:1] == ["F2"] else 0)
        k.find_end()
        self.assertEqual([s["press"]["key"] for s in k.good["one"][1] + k.good["one"][3]], ["F2"])
        self.assertTrue(any("one too many" in x for x in k.said_lines), k.said_lines)

    def test_two_rows_are_never_a_record(self):
        k = self.learner(lambda keys: 2)
        with self.assertRaises(one.NotLearned) as e:
            k.find_end()
        self.assertIn("second living row", str(e.exception))

    def test_the_keys_of_a_person_come_first(self):
        k = self.learner(lambda keys: 1 if keys == ["F7", "Enter"] else 0)
        k.answers = dict(save=["F7", "Enter"])
        k.find_end()
        self.assertEqual(k.tried[0], ["F7", "Enter"])
        self.assertEqual(k.good["name"], "the keys that a person gave")


class Asks(unittest.TestCase):
    """Every question that exists takes an answer, on the command line and at the terminal, and uses it."""

    GOOD = dict(program=("Y", "Y"), way=("Y", "Y"), save=("F10 Enter", ["F10", "Enter"]), column=("LNAME", "LNAME"), letters=("cp860", 860), show=('Down "=F" ={last-name}', ["Down", "=F", "={last-name}"]))
    BAD = dict(program=" ", way=" ", save="press ten", column=" ", letters="greek", show='Down "=F')

    def test_every_question_is_made_in_one_place(self):
        for f in pathlib.Path(learn.__file__).parent.glob("*.py"):
            if not f.name.startswith("test_") and f.name != "ask.py":
                self.assertNotRegex(f.read_text("utf8"), r"dict\(about=|[\"']about[\"']\s*:", f.name)
        self.assertEqual(set(self.GOOD), set(ask.QUESTIONS))

    def test_every_answer_is_read_on_the_command_line(self):
        for kind, (text, read) in self.GOOD.items():
            words = dict(words="Really = go (Y/N)?") if kind in ("program", "way") else dict(box="last-name") if kind == "column" else {}
            q = ask.question(kind, **words)["question"]
            told = ask.told(f"{q}={text}")
            self.assertEqual(told, dict(question=q, answer=text), kind)
            self.assertEqual(ask.answer([told], kind, **words), read, kind)
            self.assertIsNone(ask.answer([], kind, **words))
            with self.assertRaises(ask.BadAnswer):
                ask.answer([dict(question=q, answer=self.BAD[kind])], kind, **words)

    def test_every_answer_is_taken_at_the_terminal(self):
        for kind, (text, _) in self.GOOD.items():
            q = ask.question(kind, settles=["x"], words="Go on (Y/N)", box="last-name")
            said = [self.BAD[kind], text]
            with contextlib.redirect_stdout(io.StringIO()):
                got = learn.next_answer(dict(published=False, ask=q), [], lambda one: said.pop(0))
            self.assertEqual(got, dict(question=q["question"], answer=text), kind)
            self.assertIsNone(learn.next_answer(dict(published=False, ask=q), [got], lambda one: self.fail("asked twice")))
            self.assertIsNone(learn.next_answer(dict(published=False, ask=q), [], lambda one: None))

    def test_a_real_terminal_asks_and_takes_the_answer(self):
        run = "import sys; sys.path.insert(0, sys.argv[1]); import ask; print('GOT', repr(ask.at_terminal(ask.question('save', ['Save = F10', 'Go = F2']))))"
        pid, tty = pty.fork()
        if not pid:
            os.execv(sys.executable, [sys.executable, "-B", "-c", run, str(pathlib.Path(ask.__file__).parent)])
        seen = b""
        while b"stop here): " not in seen:
            seen += os.read(tty, 1000)
        os.write(tty, b"F10\n")
        try:
            while part := os.read(tty, 1000):
                seen += part
        except OSError:
            pass
        os.waitpid(pid, 0)
        os.close(tty)
        self.assertIn(b"Which key saves the record?", seen)
        self.assertIn(b"GOT 'F10'", seen)

    def test_an_offered_answer_can_be_given_back_as_it_stands(self):
        self.assertEqual(ask.keys("Save the record = F10"), ["F10"])

    def test_answers_of_our_own_questions_are_used_and_listed(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            given = ["Which letters does the shop use?=860", "Which keys show a saved record?=Down ={last-name} =F", "Which key saves the record?=F10"]
            k = Texts.learner(self, top, answer=given)
            self.assertEqual((k.a.letters, k.s.table, k.a.show, k.answers["save"]), (860, "cp860", ["Down", "={last-name}", "={show-3}"], ["F10"]))
            self.assertEqual(len(k.report(None, one.NotLearned("x"))["given"]["answers"]), 3)
            k.found_table, k.first_form = None, dict(cells="")
            k.brain = lambda *_, **__: dict(proven="cp437")
            k.letters()
            self.assertEqual(k.table_proof, "person", "the files say something else, and a person decided")

    def columns(self, *answers):
        k = learn.Learner.__new__(learn.Learner)
        k.told = [ask.told(a) for a in answers]
        k.boxes, k.names = [dict(key="a", at=[1, 1, 3], column="A"), dict(key="b", at=[2, 1, 3], column=None)], ["a", "b"]
        k.kinds, k.kept_boxes, k.w = dict(A={}, B={}), [], types.SimpleNamespace(known={(2, 1, 3): {}})
        k.say, k.record, k.good = (lambda _: None), (lambda _: {}), dict(one=())
        k.try_ending = lambda *_: dict(landed=True, one=())
        return k

    def test_a_named_column_is_taken_and_a_wrong_one_is_refused(self):
        k = self.columns("Where does the program keep b?=b")
        self.assertFalse(k.told_columns())
        self.assertEqual((k.boxes[1]["column"], k.boxes[1]["proof"]), ("B", "a person said so"))
        for wrong in ("A", "X"):
            with self.assertRaises(one.NotLearned):
                self.columns(f"Where does the program keep b?={wrong}").told_columns()
        k = self.columns("Where does the program keep b?=nowhere")
        self.assertTrue(k.told_columns())
        self.assertEqual(([b["key"] for b in k.boxes], k.kept_boxes), (["a"], [(2, 1, 3)]))
        self.assertFalse(self.columns().told_columns())

    def test_an_answer_on_the_way_goes_in_and_stands_in_the_map(self):
        c = copy(["Go on (Y/N)"], {})
        q = dict(active=True, judged="unknown", text="Go on (Y/N)", yes="Y", no="N", more=False)
        c.s.told, sent = [dict(question="Go on (Y/N)", answer="Y")], []
        look = lambda before=None: dict(lines=[""], here=None, keys=[], asks=None if sent else q, answers=[])
        c.look = look
        c._send = lambda may, do, **more: sent.append(more)
        c.go(["Enter"])
        self.assertEqual([s for s, _ in c.steps][:1] + [c.steps[-1][0]], ["=Y", "Enter"])
        c, sent = copy(["Go on (Y/N)"], {}), []
        c.s.told, c.look, c._send = [dict(question="Go on (Y/N)", answer="Y")], look, lambda may, do, **more: sent.append(more)
        c.go(["=Y"])
        self.assertEqual([s for s, _ in c.steps], ["=Y"], "the person's own key is the answer, so it goes in once")


class Shows(unittest.TestCase):
    """={last-name} on the way to a record is what that record holds in the box."""

    def test_a_box_name_is_no_text_of_a_person(self):
        texts = {}
        self.assertEqual(one.placeholders("show", ["={last-name}", "=F"], texts), ["={last-name}", "={show-2}"])
        self.assertEqual(texts, {"show-2": "F"})
        self.assertEqual(one.placeholders("start", ["={last-name}"], texts), ["={start-1}"], "there is no record on the way to the form")

    def test_the_value_of_the_record_is_typed(self):
        c = copy([""], {})
        c.values, c.look = {"last-name": "Olive", "sex": "F"}, lambda before=None: dict(lines=[""], here=None, keys=[], asks=None, answers=[])
        c.go(["={last-name}", "={sex}"])
        self.assertEqual("".join(chr(b) for s in c.sent for b in s["letters"]), "OliveF")
        with self.assertRaises(one.Stuck):
            c.go(["={grade}"])

    def test_a_full_box_moves_on_by_itself_and_then_enter_stays_out(self):
        for cursor, sent in (([0, 4], ["Enter"]), ([1, 0], [])):
            c = copy([""], {})
            c.values, pressed = {"last-name": "Olive"}, []
            c.look = lambda before=None: dict(lines=[""], here=[0, 0, 5], keys=[], asks=None, answers=[])
            c.press = lambda k, quiet=0: pressed.append(k)
            c.type = lambda *_, **__: c.f.update(cursor=cursor) or dict(silent=[])
            c.go(["={last-name}", "Enter"])
            self.assertEqual(pressed, sent)

    def test_only_box_names_ask_for_a_value(self):
        step = lambda t: dict(press=dict(text=t))
        self.assertEqual(learn.asks_for([step("{last-name}"), step("{show-1}"), step("F"), dict(press=dict(key="Enter"))]), ["last-name"])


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
