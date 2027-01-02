"""What may never be written down, and whose answer an answer is. python3 learn/test_private.py

It needs no old program and no container: the two other sides are played by small stand-ins.
"""
import ast, concurrent.futures, contextlib, io, json, os, pathlib, re, subprocess, sys, tempfile, types, unittest, unittest.mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import allow, ask, cloud, learn, one, out, ready, results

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
        if op == "words":
            return dict(new=[], old=[])
        if op == "old":
            return [False for _ in ask["texts"]]
        if op == "shows":
            return True
        if op == "hide":
            return [re.sub("|".join(map(re.escape, ask["texts"])), "*", line, flags=re.I) for line in ask["lines"]]
        raise AssertionError(op)

    def close(self):
        pass


def copy(lines, texts):
    c = one.Copy.__new__(one.Copy)
    c.s = types.SimpleNamespace(home="", table="cp437", texts=texts, told=[], byte=ord, quiet=0, gaps=[], secret=set(), private=out.Out(Stand))
    c.brain, c.f, c.form, c.ours, c.idle, c.typed, c.keys, c.steps, c.t0 = Stand(), dict(lines=lines, cells="", cursor=[0, 0], print="p", whole="p", rows=25), None, {}, set(), [], [], [], 0
    c.log, c.sent, c.shown, c.stood, c.tried, c.opened, c.way, c.entered, c.run, c.since, c.calm, c.filled_with, c.saves = [], [], {}, {}, None, (), (), {}, [], [], True, {}, True
    c.note = lambda what, **more: c.log.append(dict(what=what, **more))
    c._gate = lambda *_, **__: None
    c.still = lambda *_, **__: c.f
    c.look = lambda before=None: dict(lines=lines, here=[0, 0, 20], keys=[], asks=None)

    def hands(do, **more):
        c.sent.append(more)
        c.f = dict(c.f, print=c.f["print"] + "+", whole=c.f["whole"] + "+")  # each key makes another screen
        return dict(taken=True)

    c.raw = lambda at: b""
    c.hands = hands
    return c


class Texts(unittest.TestCase):
    def test_a_given_text_is_a_placeholder_from_the_first_line(self):
        texts = {}
        with unittest.mock.patch.object(sys, "stdin", io.StringIO(f"{SECRET}\n")):
            self.assertEqual(one.placeholders("start", ["Enter", "ask", "=3"], texts), ["Enter", "={start-2}", "={start-3}"])
        self.assertEqual(texts, {"start-2": SECRET, "start-3": "3"})

    def test_a_longer_text_on_the_command_line_is_refused(self):
        """Red before: every program of this computer could read it there, and the shell kept it."""
        for option in ("--start", "--menu", "--show"):
            with tempfile.TemporaryDirectory() as t:
                p = subprocess.run([sys.executable, "-B", str(pathlib.Path(learn.__file__)), t, "--run", "A.EXE", "--out", f"{t}/out", "--work", t, option, "Enter", "=q7"], capture_output=True, text=True)
                self.assertEqual(p.returncode, 1)
                self.assertRegex(p.stderr, rf"^key 2 of {option[2:]} is a text and not one letter: write the word ask in its place[^.\n]*\n$")
                self.assertNotIn("q7", p.stdout + p.stderr + "".join(f.read_text("utf8") for f in pathlib.Path(t).rglob("*") if f.is_file()))

    def test_a_text_is_typed_where_it_does_not_show_or_comes_from_the_input(self):
        with unittest.mock.patch.object(ask, "sys", types.SimpleNamespace(stdin=types.SimpleNamespace(isatty=lambda: True))), unittest.mock.patch.object(ask.getpass, "getpass", lambda _: SECRET):
            self.assertEqual(ask.secret("start-1"), SECRET)
        with unittest.mock.patch.object(sys, "stdin", io.StringIO("one \r\n\n")):
            self.assertEqual(ask.secret("start-1"), "one ")
            for _ in range(2):  # an empty line, and no line at all
                with self.assertRaises(ask.BadAnswer):
                    ask.secret("start-2")

    def test_the_real_text_goes_to_the_program_and_not_into_the_log(self):
        c = copy(["Password"], {"start-1": SECRET})
        c.go(["={start-1}"])
        self.assertEqual("".join(chr(s["byte"]) for s in c.sent), SECRET)
        self.assertNotIn(SECRET[1:], json.dumps([c.log, c.keys, [s[0] for s in c.steps]]), "nor a part of it")
        c = copy(["Password"], {"start-1": "7"})
        c.go(["={start-1}"])
        self.assertEqual(c.sent, [dict(byte=ord("7"), seen="p")])
        self.assertNotIn('"7"', json.dumps([c.log, c.keys]))

    def test_a_missing_text_stops(self):
        with self.assertRaises(one.Stuck):
            copy([""], {}).go(["={start-1}"])

    def learner(self, top, private=None, given="", **keys):
        (top / "given").mkdir()
        (top / "given/A.DBF").write_bytes(b"x")
        a = types.SimpleNamespace(work=top, folder=top / "given", run="A.EXE", letters=437, conf=[], quiet=0, id="a", language="en", layout=None,
                                  **{**dict(out=top, start=[], menu=[], show=[], answer=[]), **keys})
        real, learn.Brain = learn.Brain, Stand
        try:
            with contextlib.redirect_stderr(io.StringIO()) as self.err, unittest.mock.patch.object(sys, "stdin", io.StringIO(given)):
                return learn.Learner(a, private)
        finally:
            learn.Brain = real

    def test_map_report_and_log_hold_no_given_text(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            k = self.learner(top, given=f"{SECRET}\n", start=["ask", "=k"], menu=["=3"], show=["=9"])
            first, menu = dict(lines=["Password"]), dict(lines=[f"Welcome {SECRET}", "3. Items"])
            k.steps_seen = [("={start-1}", first), ("={start-2}", first), ("={menu-1}", menu), (None, menu)]
            k.trail, k.w = [dict(kind="box", at=(1, 2, 3))], types.SimpleNamespace(known={}, broke={})
            k.split, k.end = 2, f"the line {SECRET} came"  # the walk stopped there
            k.draft_keys()
            made = [s["press"] for s in k.start_steps + k.menu_steps]
            self.assertEqual(made, [{"text": "{start-1}"}, {"text": "{start-2}"}, {"text": "{menu-1}"}])
            fail = one.NotLearned(f"waited for WELCOME {SECRET.upper()}", [learn.ask.question("program", [], words=f"Is {SECRET} right?")])
            k.say(str(fail))
            report = k.report(None, fail)
            k.private.write(top / "report.json", report), k.private.write(top / "page.md", learn.page(report, None))
            written = json.dumps([made, k.menu_steps, k.start_steps]) + "".join(p.read_text("utf8") for p in top.rglob("*") if p.is_file())
            self.assertNotIn(SECRET.upper(), written)
            self.assertNotIn(SECRET, written)
            self.assertNotIn('"=k"', written)
            self.assertNotIn('"=9"', written)
            self.assertIn("{start-1}", written)
            self.assertIn("the line * came", written)

    BUILT = dict(map=dict(startKeys=[dict(press=dict(text="{start-1}"))], expectTitle=dict(text="Customers")), form=dict(name="Customers", fields=[dict(label="Name", hint=None)]))

    def test_a_given_text_like_a_property_name_changes_nothing(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            self.learner(top, given="press\nlabel\n", start=["ask"], menu=["ask"])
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
            with self.assertRaises(one.NotLearned):
                learn.write_tested(pathlib.Path(t), other, shas, self.Writer(lambda raw: self.fail("not even for a moment")))
            self.assertEqual(list(pathlib.Path(t).iterdir()), [])

    class Writer(out.Out):
        def __init__(self, turn):
            super().__init__(Stand)
            self.turn = turn

        def put(self, path, raw, new=True):
            super().put(path, self.turn(raw), new)

    def test_a_file_that_is_not_what_was_tested_goes_away(self):
        with tempfile.TemporaryDirectory() as t:
            shas = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}
            with self.assertRaises(one.NotLearned):
                learn.write_tested(pathlib.Path(t), self.BUILT, shas, self.Writer(lambda raw: raw.replace(b"Customers", b"Customer")))
            self.assertEqual(list(pathlib.Path(t).iterdir()), [])

    def test_a_map_with_a_private_text_is_not_written(self):
        with tempfile.TemporaryDirectory() as t:
            shas, private = {n: learn.digest(self.BUILT[n]) for n in self.BUILT}, out.Out(Stand)
            private.hold("fields")
            learn.write_tested(pathlib.Path(t), self.BUILT, shas, private)  # the name of a field is no text of a person
            private.hold("customers")
            with self.assertRaises(one.NotLearned) as e:
                learn.write_tested(pathlib.Path(t), self.BUILT, shas, private)
            self.assertEqual(list(pathlib.Path(t).iterdir()), [])
            self.assertNotIn("customers", str(e.exception).lower())

    def test_a_map_goes_out_only_when_cleaning_changes_nothing(self):
        """The same decision as for a report. A text inside a longer word, a short one, and one in a key of the data count too."""
        real = lambda: out.Out(one.Brain)
        for secret, place in (("hunter2x", dict(label="hunter2xA")), ("hunter2x", dict(waitFor="Mr Hunter2")), ("ab", dict(oldLabel="ab 1")), ("hunter2x", {"hunter2x": 1}), ("hunter2x", dict(press=dict(text="hunter2x")))):
            with tempfile.TemporaryDirectory() as t:
                private = real()
                self.addCleanup(private.close)
                private.hold(secret)
                with self.assertRaises(out.Private, msg=place):
                    private.exact(pathlib.Path(t) / "map.json", out.as_file(dict(boxes=[place])).encode())
                self.assertEqual(list(pathlib.Path(t).iterdir()), [])
        with tempfile.TemporaryDirectory() as t:
            private = real()
            self.addCleanup(private.close)
            for text in ("ABCDEF", "start", "Enter", "d41d8cd9"):
                private.hold(text)
            fine = dict(text=dict(provenLetters="ABCDEFGH", tableSha="d41d8cd98f00"), startKeys=[dict(press=dict(text="{start-1}"), waitFor="Anna"), dict(press=dict(key="Enter")), dict(press=dict(text="3"))])
            private.exact(pathlib.Path(t) / "map.json", out.as_file(fine).encode())
            self.assertEqual(json.loads((pathlib.Path(t) / "map.json").read_text()), fine)

    def test_a_letter_outside_the_table_is_not_repeated(self):
        with tempfile.TemporaryDirectory() as t, self.assertRaises(SystemExit):
            self.learner(pathlib.Path(t).resolve(), given="p\u0141ss\n", start=["ask"])
        self.assertIn("start-1 has a letter", self.err.getvalue())
        self.assertNotIn("\u0141", self.err.getvalue())


class Exit(unittest.TestCase):
    """Everything that learn/ writes or prints goes through out.py."""

    TOP = pathlib.Path(learn.__file__).parent
    # Who may open a file for writing or print past it, and why that is safe.
    PAST = {
        "out.py": "it is the way out",
        "hands.py": "it runs inside the closed container and has no files of ours. Its only way out is the pipe to box.py",
        "fetch.py": "it copies the files of the old program byte for byte, into the folder of the run, and looks at none of them",
    }

    @staticmethod
    def past(code):
        """The lines that write or print by themselves."""
        found, numbers = [], lambda a: isinstance(a, ast.Constant) and isinstance(a.value, int)
        for n in ast.walk(ast.parse(code)):
            if isinstance(n, ast.Raise) and isinstance(n.exc, ast.Call) and getattr(n.exc.func, "id", "") == "SystemExit":
                found.append(n.lineno)
            if isinstance(n, ast.Attribute) and n.attr in ("stdout", "stderr", "__stdout__", "__stderr__") and getattr(n.value, "id", "") == "sys":
                found.append(n.lineno)
            if not isinstance(n, ast.Call):
                continue
            name, args = getattr(n.func, "attr", None) or getattr(n.func, "id", ""), list(n.args)
            owner = getattr(getattr(n.func, "value", None), "id", "")
            modes = [a for a in args + [k.value for k in n.keywords if k.arg == "mode"] if isinstance(a, ast.Constant) and isinstance(a.value, str)]
            write = any(re.fullmatch(r"[rwaxbt+]*[wax+][rwaxbt+]*", a.value) for a in modes)
            flags = any(isinstance(a, ast.Attribute) and a.attr in ("O_WRONLY", "O_RDWR", "O_CREAT", "O_APPEND") for a in ast.walk(n))
            ours = owner in ("PLAIN", "private", "out") or getattr(getattr(n.func, "value", None), "attr", "") in ("private", "out")
            if (
                name in ("print", "input", "write_text", "write_bytes", "dump", "print_exc", "basicConfig", "writelines", "ArgumentParser") and not ours
                or name == "open" and (write or flags) or name == "fdopen" and write
                or name == "write" and not ours and getattr(getattr(n.func, "value", None), "attr", "") != "stdin"  # to our own program
                or name == "exit" and owner == "sys" and n.args and not (numbers(n.args[0]) or isinstance(n.args[0], (ast.IfExp, ast.Attribute)))
            ):
                found.append(n.lineno)
        return found

    def test_nothing_goes_past_the_way_out(self):
        files = [p for p in self.TOP.rglob("*.py") if not p.name.startswith("test_")]
        self.assertGreater(len(files), 12)
        asks = re.compile(r"(stdin|stdout)\.isatty\(\)")
        for p in files:
            code = p.read_text("utf8")
            lines = [n for n in self.past(code) if not asks.search(code.splitlines()[n - 1])]
            self.assertEqual(bool(lines), p.name in self.PAST, f"{p.name}: {lines}")

    def test_the_search_finds_each_way(self):
        for code in ("print(1)", "open('a', 'w')", "open(p, mode='ab')", "p.write_text('x')", "p.open('x')", "sys.exit(str(e))", "raise SystemExit(f'{x}')", "sys.stderr.write(x)", "f.write(x)",
                     "json.dump(x, f)", "os.write(1, b'')", "os.open(p, os.O_WRONLY | os.O_CREAT)", "input('x')", "os.fdopen(n, 'wb')", "traceback.print_exc()", "argparse.ArgumentParser()"):
            self.assertEqual(self.past(code)[:1], [1], code)
        for code in ("open(p)", "open(p, 'rb')", "os.open(p, os.O_RDONLY)", "sys.exit(3)", "PLAIN.write(p, x)", "self.private.write(p, x)"):
            self.assertEqual(self.past(code), [], code)

    def test_a_wrong_command_line_is_not_repeated(self):
        for words in (["x", "--run", "A", "--out", "/tmp/x", "--strat", f"={SECRET}"], ["x", "--run", "A", "--out", "/tmp/x", "--quiet", SECRET]):
            p = subprocess.run([sys.executable, "-B", self.TOP / "learn.py", *words], capture_output=True, text=True)
            self.assertEqual(p.returncode, 2)
            self.assertNotIn(SECRET, p.stdout + p.stderr)

    def test_an_error_that_nobody_expected_is_cleaned(self):
        code = "import out,threading,test_private as t; o=out.Out(t.Stand); o.hold(t.SECRET); o.watch(); x=threading.Thread(target=lambda: {}[t.SECRET]); x.start(); x.join(); int(t.SECRET)"
        p = subprocess.run([sys.executable, "-B", "-c", code], capture_output=True, text=True, cwd=self.TOP)
        self.assertEqual((p.returncode, p.stderr.count("Traceback")), (1, 2))
        self.assertNotIn(SECRET, p.stdout + p.stderr)

    def test_an_error_that_cannot_be_cleaned_says_only_its_kind(self):
        """Also when the program that cleans is broken itself, in the main part and in a thread, and when the learner stops by itself."""
        code = """if True:
            import out, sys, threading, test_private as t
            def broken(op, **more): raise RuntimeError(more["lines"])
            o = out.Out(lambda: broken); o.hold(t.SECRET); o.watch()
            x = threading.Thread(target=lambda: {}[t.SECRET]); x.start(); x.join()
            try: o.stop(t.SECRET)
            except SystemExit: pass
            try: o.say(t.SECRET)
            except RuntimeError: pass
            int(t.SECRET)"""
        p = subprocess.run([sys.executable, "-B", "-c", code], capture_output=True, text=True, cwd=self.TOP)
        self.assertNotIn(SECRET, p.stdout + p.stderr)
        self.assertEqual((p.returncode, p.stdout), (1, ""))
        self.assertEqual([line.split(":")[0].split(",")[0] for line in p.stderr.splitlines()], ["KeyError", "the learner stopped", "ValueError"])

    def test_after_a_broken_answer_the_next_one_comes_from_a_new_program(self):
        made = []

        def make():
            made.append(Stand() if made else lambda op, **_: 1 / 0)
            return made[-1]

        o = out.Out(make)
        o.hold(SECRET)
        with self.assertRaises(ZeroDivisionError):
            o.clean(SECRET)
        self.assertEqual((o.clean(f"a {SECRET}"), len(made)), ("a *", 2))

    def test_the_whole_thing_is_cleaned(self):
        o = out.Out(Stand)
        o.hold(SECRET)
        got = o.clean(dict(a=[dict(stoppedAt=dict(line=f"waits for {SECRET}"))], fate="x", found={f"{SECRET}-box": (1, SECRET.upper())}, state=SECRET))
        self.assertEqual(got, dict(a=[dict(stoppedAt=dict(line="waits for *"))], fate="x", found={"*-box": (1, "*")}, state=SECRET), "and the few fields of AS_IS stay")


class Lost(unittest.TestCase):
    """A program that still draws takes the cursor away while a given text goes in."""

    def typed(self, back):
        c = copy([""], {"start-1": "ABCD"})
        looks = []

        def gate(press, name, text=None):
            if text and "typed" in text and len(text["typed"][1]) == 2:
                looks.append(1)
                if not back or len(looks) == 1:  # gone for ever, or only for one look
                    raise one.Unproven("the cursor is somewhere else")

        c._gate, stop = gate, ""
        try:
            c.go(["={start-1}"])
        except one.Unproven:
            stop = "!"
        return "".join(chr(s["byte"]) for s in c.sent) + stop

    def test_the_rest_goes_in_when_the_cursor_is_back(self):
        self.assertEqual(self.typed(True), "ABCD")

    def test_nothing_more_goes_in_when_it_is_somewhere_else(self):
        self.assertEqual(self.typed(False), "AB!")


class Gate(unittest.TestCase):
    """Every key asks the gate, and it goes in only on the screen that the gate saw."""

    def copy(self, say, moved=(), deaf=()):
        c = copy([""], {})
        del c._gate
        moved, c.hears = list(moved), []

        def brain(op, press=None, text=None, form=None, **_):
            if op == "may":
                c.hears.append(("may", press, text))
                no = say(press, text)
                return no and dict(kind=no, why="no")
            if op == "shows":
                return True
            return dict(lines=[""], here=[0, 0, 9], asks=None, answers=[], keys=[])

        def hands(do, **more):
            if do == "still":
                return dict(c.f)
            c.hears.append((do, more.get("byte", more.get("name"))))
            if moved and moved.pop(0):
                return dict(moved=True)
            if more.get("byte") not in deaf:
                c.f = dict(c.f, print=c.f["print"] + "+", whole=c.f["whole"] + "+")
            return dict(taken=True)

        c.brain, c.hands, c.around = brain, hands, lambda: {}
        c.still = lambda *_, **__: setattr(c, "f", dict(c.f)) or c.f
        return c

    def sent(self, c):
        return [x for x in c.hears if x[0] != "may"]

    def test_nothing_goes_in_when_the_place_is_not_proven(self):
        for no, error in (("ended", one.Ended), ("unknown", one.Unproven), ("unproven", one.Unproven)):
            c = self.copy(lambda *_: no)
            for act in (lambda: c.type([0, 0, 9], "ABC"), lambda: c.press("Enter"), lambda: c.command("Y"), lambda: c.clear([0, 0, 9])):
                try:
                    act()
                except (one.Stuck, one.Danger) as e:
                    self.assertIsInstance(e, error)
            self.assertEqual(self.sent(c), [], no)

    def test_every_letter_asks_the_gate_with_all_that_went_in_before(self):
        c = self.copy(lambda *_: None)
        self.assertEqual(c.type([0, 0, 9], "ABC")["typed"], 3)
        self.assertEqual([h[0] for h in c.hears], ["may", "letter"] * 3)
        self.assertEqual(self.sent(c), [("letter", 65), ("letter", 66), ("letter", 67)])
        self.assertEqual([h[2]["typed"][1] for h in c.hears[2::2]], ["A", "AB"])

    def test_the_rest_stays_out_when_a_letter_did_something_else(self):
        c = self.copy(lambda press, text: "differs" if text and text.get("typed", ["", ""])[1] == "AB" else None)
        with self.assertRaises(one.Differs):
            c.type([0, 0, 9], "ABC")
        self.assertEqual(self.sent(c), [("letter", 65), ("letter", 66)])

    def test_a_letter_that_does_nothing_gets_one_more_chance_and_then_the_text_stops(self):
        c = self.copy(lambda *_: None, deaf=[66])
        got = c.type([0, 0, 9], "ABC")
        self.assertEqual((got["typed"], got["silent"], c.tried), (1, [1], "B"))
        self.assertEqual(self.sent(c), [("letter", 65), ("letter", 66), ("letter", 66)])
        c = self.copy(lambda *_: None, deaf=[66])
        self.assertEqual(c.type([0, 0, 9], "ABC", skip=True)["typed"], 2, "only to learn which letters a box takes")

    def test_words_in_a_place_need_a_cursor_that_walks(self):
        c = self.copy(lambda press, text: "walk" if text and "walked" not in text else None)
        c.type([0, 0, 9], "A")
        self.assertEqual(self.sent(c), [("key", "Right"), ("key", "Left"), ("letter", 65)])
        c = self.copy(lambda press, text: "walk" if text else None)
        with self.assertRaises(one.Unproven):
            c.type([0, 0, 9], "A")
        self.assertEqual(self.sent(c), [("key", "Right"), ("key", "Left")])

    def test_a_box_is_emptied_only_while_it_is_proven(self):
        c = self.copy(lambda press, text: "unknown" if text else None)
        c.content = lambda at: "Anna"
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


class Proof(unittest.TestCase):
    """The proof gets raw things: files, screens, keys. The learner hands them on and adds no conclusion of its own."""

    def ask(self, made, said=None):
        k = learn.Learner.__new__(learn.Learner)
        k.other = None
        k.s, k.rewrites, k.form_opened, k.new, k.a, asked = types.SimpleNamespace(home="", seen=[{(1, 1, 5): "1005"}], visits=[]), False, "empty", lambda name: name, types.SimpleNamespace(unseen=5), []
        k.record, k.say = lambda n: dict(price=str(n)), lambda *_: None
        k.each, k.brain, k.boxes = lambda jobs: [f(*rest) for f, *rest in jobs], lambda op, **more: more, [dict(key="price", at=[1, 1, 5])]

        def brain(op, **more):
            self.assertEqual(op, "proof")
            asked.append(more)
            return dict(dict(state="notSaved", openedAgain=False, lookedUp=False, older=False, readBack={}), **(said or {}))

        k.brain_new = brain
        real, learn.type_record = learn.type_record, lambda *_, **__: made
        again, learn.open_again = learn.open_again, lambda *_: dict(run="again", stop=None, files="end")
        k.setup = lambda **_: None
        try:
            k.test(dict(map={}, form={}))
        finally:
            learn.type_record, learn.open_again = real, again
        return asked, k

    def test_the_proof_gets_the_run_and_the_files(self):
        asked, k = self.ask(dict(after="x", stop=None, run="run"))
        self.assertEqual(asked[5], dict(map={}, before="", after="x", asked=dict(price="5"), run="run", again=["again", "empty", "end"], later=None))
        self.assertEqual([a["later"] for a in asked], [["x", {"price": "16"}], *[None] * 9], "one record is looked up with another one behind it, and that one goes along with its own values")
        self.assertEqual(k.verdict["tries"][5], dict(part="unseen", values=dict(price="5"), map=k.shas["map"], state="notSaved", openedAgain=False, lookedUp=False, older=False, readBack={}))
        self.assertEqual(k.verdict["earlier"], [dict(price="1005")], "what any copy typed before, the walks too")

    def test_a_run_that_stopped_is_not_opened_again(self):
        asked, _ = self.ask(dict(after="x", stop="s", run="run"))
        self.assertEqual({str(a["again"]) for a in asked}, {"None"})

    def test_no_files_at_all_prove_nothing(self):
        asked, k = self.ask(dict(after=None, stop="the emulator", run=None))
        self.assertEqual((asked, {g["state"] for g in k.tries}), ([], {"notSaved"}))

    def test_a_part_of_the_values_is_no_record(self):
        k = learn.Learner.__new__(learn.Learner)
        g = dict(values=dict(a="1", b="2", c=""), landed=dict(found=dict(a=["A"])))
        self.assertEqual((k.held(g), k.held(dict(g, landed=None))), ((1, 2), (0, 2)))
        note = lambda **found: k.ending(dict(g, name="F10", rows=1, stop=None, landed=dict(found=found)))
        self.assertEqual((note(a=["A"])["record"], note(a=["A"], b=["B"])["record"]), (False, True))


class Map(unittest.TestCase):
    """What a failed test leaves behind, and which file a try is read from."""

    def once(self, published):
        built = Texts.BUILT
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            (top / "given").mkdir(), (top / "given/A.DBF").write_bytes(b"x")
            (top / "out/traces").mkdir(parents=True), (top / "out/old.txt").write_text("")
            a = types.SimpleNamespace(work=None, folder=top / "given", out=top / "out", run="A.EXE", letters=437, conf=[], quiet=0, id="a", language="en", layout=None, unseen=0, start=[], menu=[], show=[], answer=[])

            def go(k):
                k.shas = {n: learn.digest(built[n]) for n in built}
                k.verdict = dict(published=published, why=["no"])
                k.boxes = [dict(key=n, whose=w, at=[1, 1, 9], how=0, guess=dict(kind="text", label=n)) for n, w in (("name", "ours"), ("city", "borrowed"))]
                k.tries, k.report = [dict(part="test", values=dict(name="Anna", city="Springfield"))], lambda *_: dict(published=published, why="", seconds=0)
                return built

            real = learn.Brain, learn.Learner.go, learn.page
            learn.Brain, learn.Learner.go, learn.page = Stand, go, lambda *_: ""
            try:
                with contextlib.redirect_stdout(io.StringIO()):
                    learn.once(a, top)
            finally:
                learn.Brain, learn.Learner.go, learn.page = real
            self.assertTrue(os.access(top / "out/traces", os.X_OK), "red before: a folder lost the right to be opened, and the run ended there")
            self.assertEqual((top / "out/old.txt").stat().st_mode & 0o777, 0o600)
            self.assertNotIn("Springfield", "".join(p.read_text() for p in (top / "out").iterdir() if p.is_file()), "a value of the shop")
            return sorted(p.name for p in (top / "out").glob("*.json"))

    def test_a_map_that_failed_its_test_is_not_written(self):
        self.assertEqual(self.once(False), ["report.json"])
        self.assertEqual(self.once(True), ["form.json", "map.json", "records.json", "report.json"])

    def test_every_try_is_read_from_the_file_of_the_record(self):
        k, asked = learn.Learner.__new__(learn.Learner), []
        k.s, k.file = types.SimpleNamespace(home="", table="cp437"), "B.DBF"
        k.brain = lambda op, **more: asked.append(more["file"]) or []
        k.landed(dict(after="x"), dict(a="1")), k.ours_made(dict(after="x"), dict(a="1")), k.my_row(dict(after="x"))
        self.assertEqual(asked, ["B.DBF"] * 3)

    def test_a_record_of_any_earlier_copy_is_told_to_the_rule(self):
        """The copy that only looked around typed Anna, when nobody knew yet how wide the box is. So Anna is no new record later."""
        k, told = learn.Learner.__new__(learn.Learner), {}
        k.s, k.a = types.SimpleNamespace(seen=[{(3, 10, 24): "Anna"}]), types.SimpleNamespace(unseen=1)
        k.boxes, k.say = [dict(key="name", at=[3, 10, 10])], lambda *_: None
        k.record, k.each = lambda s: dict(name=f"S{s}"), lambda jobs: [dict(part=p, values=v, map="m", state="saved", openedAgain=True, lookedUp=True, older=False, readBack=v) for _, p, v, *_ in jobs]
        k.brain = lambda op, **more: told.update(more) or dict(published=False)
        k.test(Texts.BUILT)
        self.assertEqual(told["earlier"], [dict(name="Anna")])
        self.assertEqual({t["part"] for t in told["tries"]}, {"test", "unseen"})

    def words(self, open_row, texts=None, menu="1. New  F. Last", good=True, old=(), asks=None):
        """The words of two proven records. The program is played: one menu in front of every key."""
        k = learn.Learner.__new__(learn.Learner)
        m = dict(startKeys=[dict(press=dict(key="Enter"))], pathKeys=[], endKeys=[dict(press=dict(key="F10"))], leaveKeys=[], openRow=open_row, boxes=[dict(key="name", at=[3, 10, 10], column="NAME")],
                 expectTitle=dict(row=1, col=1, text="Customers"), keyColumn="NAME", afterSaveAnswers=[], dangerKeys=[], maskedCells=[])
        k.s, k.rewrites, k.form_opened, k.texts, k.private = types.SimpleNamespace(table="cp437", home="", visits=[]), False, None, texts or {}, types.SimpleNamespace(clean=lambda x: x)
        k.record, k.new, k.setup, k.say = lambda s: dict(name=f"Sample {s}"), lambda part: part, lambda **_: None, lambda *_: None
        k.each, k.old, self.asked = (lambda jobs: [f(*rest) for f, *rest in jobs]), (lambda ts: [t in old for t in ts]), []
        k.boxes = [dict(key="name", whose="ours", at=[3, 10, 10], guess=dict(kind="text"))]
        k.proof = lambda _, values, *__: dict(state="saved" if good else "notSaved", openedAgain=True)

        def brain(op, **more):
            if op == "words":
                self.asked.append(more["moment"])
                return dict(new=["Sample 17", "Secretword", "Shop Words", "Good words"], old=["Standing"])
            if op == "line":
                return dict(row=23, col=9, width=71, text=asks) if more["cue"] in asks and len(more["on"]) == 2 else None
            return dict(lines=[menu]) if op == "look" else Stand()(op, **more)

        k.brain = brain
        made = [("startKeys", 0, dict(n=0)), ("endKeys", 0, dict(n=1))]
        if asks:
            m["afterSaveAnswers"] = [dict(whenShown="New number", press=[dict(text="Y")])]
        if not asks:
            k.question_lines = lambda *_: None
        real = learn.type_record, learn.open_again
        learn.type_record = lambda *_, **__: dict(asked_on=[("New number", dict(n=3))] if asks else [], after="x", stop=None, before=made, run=dict(last=dict(n=9)))
        learn.open_again = lambda *_, **__: dict(run=1, files="end", before=[("startKeys", 0, dict(n=0))] + [("openRow", i, dict(n=5 + i)) for i in range(len(open_row["keys"]))])
        try:
            return k.fill_words(dict(map=m))["map"]
        finally:
            learn.type_record, learn.open_again = real

    def test_every_row_gets_words_of_the_program_and_none_of_a_person_or_the_shop(self):
        last = dict(by="last", keys=[dict(press=dict(key="End")), dict(press=dict(key="Up"), waitFor="kept")])
        m = self.words(last, texts={"start-1": "secretword"}, old=["Shop Words"])
        self.assertEqual([m["startKeys"][0]["waitFor"], m["endKeys"][0]["waitFor"], *[s["waitFor"] for s in m["openRow"]["keys"]]], ["Good words", "Good words", "Good words", "kept"])
        self.assertEqual([f["n"] for f in self.asked[1]["gone"]], [9, 9], "the words of the ending must go away")

    def test_without_two_proven_records_no_words_come(self):
        m = self.words(dict(by="last", keys=[dict(press=dict(key="End"))]), good=False)
        self.assertNotIn("waitFor", json.dumps(m))

    def test_a_question_on_one_row_gets_its_line_and_no_text_of_the_shop(self):
        """Red before: the program wipes that line after the answer, and without it in the map the driver took this for something unknown."""
        way = lambda: dict(by="key", keys=[dict(press=dict(key="F7"))])
        line = lambda asks, **more: self.words(way(), asks=asks, **more)["afterSaveAnswers"][0].get("line")
        self.assertEqual(line("New number! Add (Y/N)?")["text"], "New number! Add (Y/N)?")
        self.assertIsNone(line("New number for Sample 17?"), "a value of the record")
        self.assertIsNone(line("New number for Anna?", old=["New number for Anna?"]))
        self.assertIsNone(line("New number for rosebud?", texts={"start-1": "rosebud"}))

    def test_a_letter_that_goes_on_in_another_window_is_never_typed(self):
        """Red before: S opens a second form after the save. The map offered S and said nothing."""
        def took(stays):
            k = learn.Learner.__new__(learn.Learner)
            k.boxes, k.base, k.say = [dict(key="group", whose="letter", at=[16, 64, 1], first="S", column="G")], dict(group="S"), lambda *_: None
            k.with_values = lambda records: [dict(landed=dict(found=dict(group=["G"])) if r["group"] in stays else None, stop=None, values=r, stays=stays.get(r["group"])) for r in records]
            k.pair = k.with_values([k.base, k.base])
            k.choices()
            self.assertEqual([g["values"] for g in k.pair], [k.base] * 2, "red before: the record that is shown again still held S, and the checker refused it")
            return k.boxes[0], k.base["group"]

        for back in (None, ""):  # the form went away, or stands there again. Red before for the form itself
            box, base = took(dict(S="the window 'Consorcios'", N=back))
            self.assertEqual((box["choices"], base), (["N"], "N"))
            self.assertIn("Consorcios", box["further"])
        for same in (None, "Consorcios"):  # with no other way the letters stay, and the whole map is not ready
            box, _ = took(dict(S=same, N=same))
            self.assertEqual((sorted(box["choices"]), box.get("further")), (["N", "S"], None))

    def test_a_yes_to_several_keys_is_never_a_yes_to_all(self):
        one = dict(labels=[], step="the form", keys={"Enter": None, "End": None})

        def said(*answers):
            left = list(answers)
            seat = types.SimpleNamespace(isatty=lambda: True)
            with unittest.mock.patch.object(allow, "sys", types.SimpleNamespace(stdin=seat, stdout=seat)):
                return allow.at_terminal(one, (["Form"], [0, 0]), types.SimpleNamespace(show=lambda *_: None, ask=lambda _: left.pop(0)))

        self.assertEqual(said("2"), {"Enter": False, "End": True})
        for no in ("yes", "all", "", "none", "no"):
            self.assertEqual(said(no), {"Enter": False, "End": False})

    def test_the_value_of_a_box_does_not_belong_in_the_keys_back(self):
        k = learn.Learner.__new__(learn.Learner)
        k.boxes, k.columns = [dict(key="name", column="NAME"), dict(key="code", column="CODE")], dict(key="NAME")
        ways = lambda *show: (setattr(k, "a", types.SimpleNamespace(show=list(show))), [w for _, w in k.cut_ways()])[1]
        f7 = [dict(press=dict(key="F7"))]
        self.assertEqual(ways("F7", "={name}", "Enter"), [dict(by="key", keys=f7)])
        self.assertEqual(ways("F7", "={code}"), [dict(by="column", column="CODE", keys=f7)])
        for other in (("F7", "={name}", "Down"), ("F7", "={name}", "={code}"), ("={name}",), ("F7", "={show-2}"), ("F7",)):
            self.assertEqual(ways(*other), [], other)

    def test_a_box_may_stay_empty_only_when_its_own_column_is_empty(self):
        for found, row, required in ((dict(b=["B"]), dict(A=" "), False), (dict(b=["B"]), dict(A="other"), True), (dict(b=["C"]), dict(A=""), True)):
            k = learn.Learner.__new__(learn.Learner)
            k.boxes, k.base = [dict(key="a", column="A"), dict(key="b", column="B")], dict(a="1", b="2")
            k.kinds = dict(A=dict(type="C"), B=dict(type="C"))
            k.with_values = lambda vs: [dict(landed=dict(found=found), stop=None) for _ in vs]
            k.my_row = lambda g: row
            k.empties()
            self.assertEqual(k.boxes[0]["required"], required, (found, row))


class Fixed(unittest.TestCase):
    def test_a_private_text_among_the_fixed_words_of_the_form_stops_the_map(self):
        """The map holds a hash of these words. With a password among them, the hash could be used to find it."""
        for line, where in ((f"User {SECRET}   Name", "fixed"), (f"User Anna       {SECRET}", "box")):
            k, asked = learn.Learner.__new__(learn.Learner), []
            k.private = out.Out(Stand)
            k.private.hold(SECRET)
            k.a, k.s = types.SimpleNamespace(id="a", form="f", name=None, language="en"), types.SimpleNamespace(table="cp437", conf={}, home="")
            k.boxes, k.kinds, k.base = [dict(key="name", column="N", at=[0, 16, 10], required=True, capitals=False, whose="ours", how=0, guess={})], dict(N=dict(type="C")), dict(name="x")
            k.good, k.form_opened, k.columns = dict(plan=dict(maskedCells=[], endKeys=[], leaveKeys=[], afterSaveAnswers=[]), after=""), "form", dict(key="N")
            k.table_proof, k.proven, k.start_steps, k.menu_steps, k.names, k.file, k.pair = "", "", [], [], [], "A.DBF", ()
            k.brain_new = lambda op, line=line, asked=asked, **_: asked.append(op) or dict(title=dict(text="T"), look=dict(lines=[line], keys=[], danger=[]), print="0", build=dict(problems=[]))[op]
            if where == "box":
                k.build({})
                self.assertIn("build", asked)
            else:
                with self.assertRaises(one.NotLearned) as e:
                    k.build({})
                self.assertNotIn(SECRET, str(e.exception))
                self.assertNotIn("print", asked, "no hash was made")


class Ending(unittest.TestCase):
    """A box is left alone after the ending was found. The words that came behind that box may never come again."""

    def again(self, stops, lands=True):
        k, ran = learn.Learner.__new__(learn.Learner), []
        end = [dict(press={"key": "Esc"}, waitFor="Press Enter twice"), dict(press={"key": "Esc"}, waitFor="Main Menu")]
        k.good, k.base, k.say = dict(one=("x", end, [], [])), {}, lambda *_: None

        def try_ending(one, values):
            ran.append([s.get("waitFor") for s in one[1]])
            return dict(one=one, landed=lands or None, stop="waited for 'Press Enter twice'" if stops(one[1]) else None)

        k.try_ending = try_ending
        k.end_again()
        return k, ran

    def test_words_that_never_come_again_are_no_part_of_the_ending(self):
        k, ran = self.again(lambda end: "waitFor" in end[0])
        self.assertEqual(ran, [["Press Enter twice", "Main Menu"], [None, "Main Menu"]])
        self.assertIsNone(k.good["stop"])

    def test_words_that_still_come_stay(self):
        self.assertEqual(self.again(lambda end: False)[1], [["Press Enter twice", "Main Menu"]])

    def test_an_ending_that_still_stops_is_none(self):
        with self.assertRaises(one.NotLearned):
            self.again(lambda end: True)
        with self.assertRaises(one.NotLearned):
            self.again(lambda end: False, lands=False)


class Letters(unittest.TestCase):
    def test_one_letter_that_a_box_changes_does_not_hide_the_others(self):
        k = learn.Learner.__new__(learn.Learner)
        k.a, k.kinds, k.base, k.say = types.SimpleNamespace(letters=437), dict(A=dict(type="C", len=30)), dict(a="Plain one"), lambda *_: None
        k.boxes = [dict(key="a", at=[3, 3, 30], column="A", whose="ours", capitals=False, guess=dict(kind="text"))]

        def run(v):
            """The box shows another letter for ^ and the text stops there."""
            bad = v["a"].find("^")
            if bad < 0:
                return dict(after="x", stop=None, at_box=None, sent={}, shown={(3, 3, 30): v["a"]}, row=dict(A=v["a"]))
            return dict(after="x", stop="s", at_box="a", sent=dict(a="^"), shown={(3, 3, 30): v["a"][:bad] + "?"}, row={})

        k.pair, k.with_values, k.my_row = [run(k.base)], lambda vs: [run(v) for v in vs], lambda g: g["row"]
        k.prove_letters()
        self.assertNotIn("^", k.proven)
        self.assertEqual({chr(c) for c in range(33, 127)} - set(k.proven), {"^"})
        self.assertGreater(len(k.proven), 150)


class Ends(unittest.TestCase):
    """Which ending is taken. The old program is played by a function of the keys."""

    def learner(self, rows):
        k = learn.Learner.__new__(learn.Learner)
        k.s, k.answers, k.end, k.tail, k.form = types.SimpleNamespace(table="cp437", home="", idle=[]), dict(save=None), "a file changed", [], None
        k.w, k.boxes, k.tried, k.said_lines, k.file = types.SimpleNamespace(over=None), [dict(key="a")], [], [], None
        k.record, k.say = (lambda *_: dict(a="x")), k.said_lines.append
        k.brain = lambda op, **_: dict(keys=[], danger=[])
        k.each, k.shorten = (lambda jobs: [f(*rest) for f, *rest in jobs]), lambda: None

        def try_ending(self_one, values):
            name, end, after, leave = self_one
            keys = [s["press"]["key"] for s in end + leave]
            k.tried.append(keys)
            n = rows(keys)
            return dict(name=name, values=dict(a="x"), one=self_one, landed=dict(file="A.DBF", found=dict(a=["A"])) if n == 1 else None, rows=n, stop=None, open=None)

        k.try_ending = try_ending
        return k

    def test_the_last_box_itself_can_save(self):
        k = self.learner(lambda keys: 1)
        k.find_end()
        self.assertEqual(k.good["name"], "Enter in the last box")

    def test_two_rows_are_never_a_record(self):
        k = self.learner(lambda keys: 2)
        with self.assertRaises(one.NotLearned) as e:
            k.find_end()
        self.assertIn("second living row", str(e.exception))

    def test_a_guessed_key_waits_until_what_the_program_showed_has_failed(self):
        """Red before: Enter, PageDown and F10 ran beside the right ending, and a person was asked about each of them."""
        k = self.learner(lambda keys: int(keys == ["Esc"]))
        k.find_end()
        self.assertEqual(k.tried, [["Esc"]])
        k = self.learner(lambda keys: int(keys == ["F10", "Esc", "Esc"]))
        k.find_end()
        self.assertEqual((k.tried[0], k.good["name"]), (["Esc"], "F10"))

    def test_the_keys_of_a_person_come_first(self):
        k = self.learner(lambda keys: 1 if keys == ["F7", "Enter"] else 0)
        k.answers = dict(save=["F7", "Enter"])
        k.find_end()
        self.assertEqual(k.tried[0], ["F7", "Enter"])
        self.assertEqual(k.good["name"], "the keys that a person gave")


class Asks(unittest.TestCase):
    """Every question that exists takes an answer, on the command line and at the terminal, and uses it."""

    GOOD = dict(program=("Y", "Y"), way=("Y", "Y"), save=("F10 Enter", ["F10", "Enter"]), column=("LNAME", "LNAME"), letters=("cp860", 860), allow=None, show=('Down "=F" @last_name', ["Down", "=F", "@last_name"]))
    BAD = dict(program=" ", way=" ", save="press ten", column=" ", letters="greek", show='Down "=F')

    def test_every_question_is_made_in_one_place(self):
        for f in pathlib.Path(learn.__file__).parent.glob("*.py"):
            if not f.name.startswith("test_") and f.name != "ask.py":
                self.assertNotRegex(f.read_text("utf8"), r"dict\(about=|[\"']about[\"']\s*:", f.name)
        self.assertEqual(set(self.GOOD), set(ask.QUESTIONS))

    def test_every_answer_is_read_on_the_command_line(self):
        for kind, (text, read) in {k: v for k, v in self.GOOD.items() if v}.items():
            words = dict(words="Really = go (Y/N)?") if kind in ("program", "way") else dict(box="last_name") if kind == "column" else {}
            q = ask.question(kind, **words)["question"]
            told = ask.told(f"{q}={text}")
            self.assertEqual(told, dict(question=q, answer=text), kind)
            self.assertEqual(ask.answer([told], kind, **words), read, kind)
            self.assertIsNone(ask.answer([], kind, **words))
            with self.assertRaises(ask.BadAnswer):
                ask.answer([dict(question=q, answer=self.BAD[kind])], kind, **words)

    def test_nobody_allows_keys_in_one_word(self):
        with self.assertRaises(ask.BadAnswer):
            ask.answer([dict(question=ask.question("allow")["question"], answer="all")], "allow")

    def test_an_answer_corrects_the_command_line(self):
        with tempfile.TemporaryDirectory() as t:
            k = Texts.learner(self, pathlib.Path(t).resolve(), show=["End"], answer=["Which keys show a saved record?=PageUp"])
            self.assertEqual(k.a.show, ["PageUp"])

    def test_a_text_is_no_key_that_saves(self):
        """The keys that save stand in the map, so a password would go out with it."""
        self.assertEqual(ask.save_keys('F10 "=Y"'), ["F10", "=Y"])
        with self.assertRaises(ask.BadAnswer) as got:
            ask.save_keys("F10 =SampleToken")
        self.assertNotIn("Sample", str(got.exception))

    def test_an_offered_answer_can_be_given_back_as_it_stands(self):
        self.assertEqual(ask.keys("Save the record = F10"), ["F10"])

    def test_answers_of_our_own_questions_are_used_and_listed(self):
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t).resolve()
            given = ["Which letters does the shop use?=860", "Which keys show a saved record?=Down @last_name =F", "Which key saves the record?=F10"]
            k = Texts.learner(self, top, answer=given)
            self.assertEqual((k.a.letters, k.s.table, k.a.show, k.answers["save"]), (860, "cp860", ["Down", "={last_name}", "={show-3}"], ["F10"]))
            self.assertEqual(len(k.report(None, one.NotLearned("x"))["given"]["answers"]), 3)
            k.found_table, k.first_form = None, dict(cells="")
            k.brain = lambda op, folder, screens: dict(proven="cp437")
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


class Shows(unittest.TestCase):
    """@last_name on the way to a record is what that record holds in the box."""

    def test_a_box_name_is_no_text_of_a_person(self):
        texts = {}
        self.assertEqual(one.placeholders("show", ["@last_name", "=F"], texts), ["={last_name}", "={show-2}"])
        self.assertEqual(texts, {"show-2": "F"})

    def test_the_value_of_the_record_is_typed(self):
        c = copy([""], {})
        c.values, c.look = {"last_name": "Olive", "sex": "F"}, lambda before=None: dict(lines=[""], here=[0, 0, 9], keys=[], asks=None, answers=[])
        c.go(["={last_name}", "={sex}"])
        self.assertEqual("".join(chr(s["byte"]) for s in c.sent), "OliveF")
        with self.assertRaises(one.Stuck):
            c.go(["={grade}"])

    def test_the_value_of_the_record_is_no_text_of_a_person(self):
        """What a person typed on the command line may stand beside a question. A value of the record may not."""
        c, went = copy([""], {}), []
        c.values, c.s.texts = {"last_name": "Olive"}, {"show-1": "Winter"}
        c.look = lambda before=None: dict(lines=[""], here=[0, 0, 9], keys=[], asks=None, answers=[])
        c.type = lambda at, text, ours=True, given=False, source=None: went.append((text, given)) or dict(silent=[])
        c.go(["={last_name}", "={show-1}"])
        self.assertEqual(went, [("Olive", False), ("Winter", True)])

    def test_a_full_box_moves_on_by_itself_and_then_enter_stays_out(self):
        for cursor, sent in (([0, 4], ["Enter"]), ([1, 0], [])):
            c = copy([""], {})
            c.values, pressed = {"last_name": "Olive"}, []
            c.look = lambda before=None: dict(lines=[""], here=[0, 0, 5], keys=[], asks=None, answers=[])
            c.press, c.in_box = lambda k, **_: pressed.append(k), lambda at: cursor[0] == 0
            c.type = lambda *_, **__: dict(silent=[])
            c.go(["={last_name}", "Enter"])
            self.assertEqual(pressed, sent)

    def test_only_box_names_ask_for_a_value(self):
        step = lambda t: dict(press=dict(text=t))
        self.assertEqual(learn.asks_for([step("{last_name}"), step("{show-1}"), step("F"), dict(press=dict(key="Enter"))]), ["last_name"])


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


class Ready(unittest.TestCase):
    """The two records that the real driver of the cloud types."""

    BOX = dict(dict.fromkeys(("choices", "pool", "mask", "further")), kind="text", whose="ours", at=[3, 10, 20])

    def test_one_box_for_a_free_text_gets_aa_and_zz(self):
        """Red before: each text box got its own early and late name, and which one counted was decided after the record was typed."""
        box = lambda key, **more: dict(self.BOX, key=key, **more)
        no = [box("number", kind="digits"), box("day", kind="date"), box("state", pool=["SPSPSP"]), box("city", whose="borrowed"), box("sex", at=[9, 9, 1]), box("zip", mask="99999-999")]
        self.assertEqual(ready.free_text([*no, box("name"), box("street")]), "name")
        self.assertIsNone(ready.free_text(no))
        both = [box("department", column="DEPT"), box("name", column="NAME")]
        self.assertEqual([ready.free_text(both, c) for c in ("NAME", "NUMBER")], ["name", "department"], "a list is sorted by the name, so the early and the late text go in there")
        held = []
        k = types.SimpleNamespace(s=types.SimpleNamespace(home="", table="cp437"), private=types.SimpleNamespace(hold=held.append), brain=lambda op, **more: ["Springfield"])
        records = dict(borrowed=dict(city=dict(label="City", slots=12, how=0)), records=[dict(name="Sample Olive", number="25"), dict(name="Sample Cedar", number="31")])
        self.assertEqual(ready.edges(k, "name", records), [("AA", dict(name="AAmple Olive", number="25", city="Springfield")), ("ZZ", dict(name="ZZmple Cedar", number="31", city="Springfield"))])
        self.assertEqual(held, ["Springfield"], "a value of the shop stands in no result")

    def readiness(self, boxes, text=None, records=(dict(name="Sample Olive"), dict(name="Sample Cedar"))):
        """A whole run of ready.py with a driver that is played. Gives back cloud.json, and the maps that the driver got."""
        map, maps = dict(pathKeys=[dict(press=dict(text=text or "3"))]), []
        with tempfile.TemporaryDirectory() as t:
            top = pathlib.Path(t)
            for name, data in dict(report=dict(private="", program="a", published=True, shas=dict(map=learn.digest(map)), boxes=boxes, ask=None, understood=None, tries=[], given=dict(run="", letters=437, conf=[], allowed=dict(looks=0, yes=0, no=0))),
                                   map=map, form=dict(name="F", fields=[]), records=dict(map=learn.digest(map), borrowed={}, records=records)).items():
                (top / f"{name}.json").write_text(json.dumps(data))
            good = dict(end=dict(verified=[]), file=[1], proof=dict(state="saved", openedAgain=True, lookedUp=True))
            k = types.SimpleNamespace(private=out.Out(Stand))
            with unittest.mock.patch.multiple(cloud, learner=lambda *_: k, record=lambda _, m, *__: maps.append(m) or dict(good)), unittest.mock.patch.object(ready, "ours", dict), unittest.mock.patch.object(sys, "stdin", io.StringIO(f"{SECRET}\n")), \
                 unittest.mock.patch.object(sys, "argv", ["ready.py", t, "--result", t, "--typist", "x", "--driver", "y"]), contextlib.redirect_stdout(io.StringIO()), self.assertRaises(SystemExit) as end:
                ready.main()
            said = (top / "cloud.json").read_text()
            self.assertNotIn(SECRET, said + (top / "page.md").read_text())
            self.assertEqual(json.loads((top / "map.json").read_text()), map, "the published map stays as it is")
            return json.loads(said) | dict(exit=end.exception.code), maps

    def test_without_a_box_for_a_free_text_nothing_is_proven(self):
        """Red before: AA and ZZ were looked for in every box, so two codes of a list passed as an early and a late name."""
        groups = dict(self.BOX, key="group", pool=["AA", "ZZ"])
        said, maps = self.readiness([dict(self.BOX, key="number", kind="digits"), groups], records=(dict(number="25", group="AA"), dict(number="31", group="ZZ")))
        self.assertEqual((said["usable"], said["box"], maps, said["exit"]), (False, None, [], 3))
        self.assertIn("no box for a free text", said["why"])
        said, maps = self.readiness([dict(self.BOX, key="name")])
        self.assertEqual((said["usable"], said["box"], len(maps), said["exit"]), (True, "name", 2, 0))

    def test_a_map_is_ready_only_after_one_good_record_with_aa_and_one_with_zz(self):
        """Red before: no record at all said usable, and so did a single one."""
        olive = dict(name="Sample Olive")
        for records in ((), (olive,)):
            said, _ = self.readiness([dict(self.BOX, key="name")], records=records)
            self.assertEqual((said["usable"], said["exit"]), (False, 3), len(records))

    def test_the_texts_are_asked_for_in_the_order_of_the_learner(self):
        """Red before: the names were sorted by their letters, so the line for the start went into the menu."""
        steps = ["{menu-1}", "{start-10}", "{show-1}", "{start-2}", "{menu-1}"]
        k = types.SimpleNamespace(private=out.Out(Stand))
        with unittest.mock.patch.object(sys, "stdin", io.StringIO("two\n{menu-1}\nmenu\nshow\n")):
            map, names = ready.given(k, dict(steps=steps))
        self.assertEqual(map["steps"], ["menu", "{menu-1}", "show", "two", "menu"])
        self.assertEqual(names, ["start-2", "start-10", "menu-1", "show-1"])

    def test_no_letter_of_the_shop_stands_in_the_lines_of_a_run(self):
        """Red before: one letter is too short to be hidden everywhere, and it stood in the line of its key."""
        said, todo = [], [dict(key=dict(text="7")), dict(key=dict(key="Enter")), dict(end="over")]
        k = types.SimpleNamespace(private=types.SimpleNamespace(say=lambda *lines: said.extend(lines)), s=types.SimpleNamespace(home=""))
        typist = types.SimpleNamespace(ready="ready", ask=lambda _: dict(do=todo.pop(0)))
        m = types.SimpleNamespace(look=lambda: dict(rows=25, cells="", colours="", cursor=[0, 0]), key=lambda *_: True, hands=types.SimpleNamespace(close=lambda: None))
        with unittest.mock.patch.multiple(cloud, Typist=lambda *_: typist, Machine=lambda *_: m):
            cloud.record(k, dict(boxes=[dict(key="name", column="NAME", at=[1, 1, 9])], keyColumn="NAME"), "", dict(name="Olive"), pathlib.Path("x"))
        text = " ".join(line.split("ms", 1)[1] for line in said)
        self.assertIn("Enter", text)
        self.assertNotIn("7", text)

    def test_a_text_ends_where_the_screen_shows_it(self):
        """Red before: the box of the map lay over a short box of a search. After the first letter the cursor went on into another box, and the
        second letter went in there."""
        import one
        import test_screens as t
        self.addCleanup(setattr, one, "Hands", one.Hands)
        one.Hands = t.InProcess

        def on(p, key):
            p.write(key)
            p.cursor_at = (9, 24)
        for lit, react, sent in (([[9, 16, 4], [9, 24, 8]], on, ""), ((), on, ""), ([[9, 16, 20]], t.Program.write, "AY")):
            p = t.InProcess.program = t.Program([(9, 5, "Search")], lit, (9, 16), react)
            brain = one.Brain()
            self.addCleanup(brain.close)
            m = cloud.Machine(types.SimpleNamespace(s=types.SimpleNamespace(lines=[], number=437, conf={}, table="cp437", byte=ord), private=None, brain=brain), "", "")
            m.look()
            with contextlib.suppress(cloud.Stuck):
                m.key(dict(text="AY"), dict(boxes=[dict(key="name", at=[9, 16, 20])]))
            self.assertEqual(p.letters(), sent, lit)

    def test_a_text_of_the_shop_goes_in_only_in_memory_and_the_result_says_so(self):
        """Red before: the map with the text in it was another map than the published one, and ready.py refused it."""
        said, maps = self.readiness([dict(self.BOX, key="name")], "{menu-1}")
        self.assertEqual((said["usable"], said["given"], [m["pathKeys"][0]["press"]["text"] for m in maps]), (True, ["menu-1"], [SECRET] * 2))

    def test_the_driver_gets_every_screen_that_changed_before_its_key(self):
        """Red before: the key went in on a screen that the driver never saw."""
        m, sent = cloud.Machine.__new__(cloud.Machine), []
        m.k, m.run, m.f = types.SimpleNamespace(s=types.SimpleNamespace(byte=ord)), [], dict(whole="search")
        m.hands = lambda do, seen=None, **more: sent.append((do, seen)) or dict(moved=True)
        self.assertFalse(m.key(dict(key="F2"), {}))
        self.assertEqual((sent, m.run), ([("key", "search")], []), "one try, and only on the screen that the driver saw")

    def test_a_moved_screen_and_a_key_that_nobody_took_are_two_things(self):
        """Red before: both were called another screen, and the driver sent the key once more."""
        m = cloud.Machine.__new__(cloud.Machine)
        m.k, m.run, m.f, m.hands = None, [], dict(whole="x"), lambda *_, **__: dict(moved=False, taken=False)
        with self.assertRaisesRegex(cloud.Stuck, "did not take the key"):
            m.key(dict(key="F2"), {})

    def test_a_letter_belongs_to_a_box_only_when_the_driver_says_so(self):
        """Red before: the hand looked for a box with the same value. So the 7 of a menu counted as typed for the box `code`."""
        m, steps = cloud.Machine.__new__(cloud.Machine), []
        todo = [dict(do=dict(key=dict(text="7"), box=None)), dict(do=dict(key=dict(text="7"), box="crew")), dict(do=dict(end="over"))]
        m.k, m.run, m.out, m.f = types.SimpleNamespace(s=types.SimpleNamespace(byte=ord, table=None), brain=lambda *_, **__: dict(here=None)), steps, None, dict(rows=25, cells="", colours="", cursor=[0, 0], whole="x")
        m.look, m.hands = lambda: m.f, type("H", (), dict(__call__=lambda *_, **__: dict(taken=True), close=lambda _: None))()
        k = types.SimpleNamespace(private=types.SimpleNamespace(say=lambda *_: None), s=types.SimpleNamespace(home=""))
        typist = types.SimpleNamespace(ready="ready", ask=lambda _: todo.pop(0))
        with unittest.mock.patch.multiple(cloud, Typist=lambda *_: typist, Machine=lambda *_: m):
            cloud.record(k, dict(boxes=[dict(key="code", column="CODE", at=[1, 1, 9])], keyColumn="CODE"), "", dict(code="7", crew="7"), pathlib.Path("x"))
        self.assertEqual([s["from"] for s in steps], [None, "crew"])

    def test_the_names_in_braces_are_those_of_the_contract(self):
        """Red before: a name with a large letter, or with two signs beside each other, was typed with its braces into the program."""
        for name in ("codigo_2", "someName", "name__2", "start-1"):
            self.assertEqual(one.real_text(f"{{{name}}}", {name: "x"}), "x")
            self.assertTrue(out.only_a_key(f"={{{name}}}"), name)
        for text in ("{codigo-2}", "{2nd}", "{Name}", "{a b}", "{name", "{start-0}", "{" + "a" * 81 + "}"):
            with self.assertRaises(one.Stuck, msg=text):
                one.real_text(text, {text.strip("{}"): "x"})
            self.assertFalse(out.only_a_key(f"={text}"), text)
        with self.assertRaises(ask.BadAnswer):
            one.placeholders("show", ["Enter", "@codigo-2"], {})
        self.assertEqual([one.real_text(t, {}) for t in ("{", "12")], ["{", "12"])

    def test_every_letter_of_a_text_needs_its_box(self):
        """Red before: the first letter opened a menu, and the rest of the text went in there as commands."""
        import one
        import test_screens as t
        box, real = [9, 16, 10], one.Hands
        one.Hands = t.InProcess
        self.addCleanup(setattr, one, "Hands", real)

        def typing(react):
            p = t.InProcess.program = t.Program([(9, 5, "Name"), (11, 5, "Menu")], [box], box[:2], react)
            brain = one.Brain()
            self.addCleanup(brain.close)
            k = types.SimpleNamespace(s=types.SimpleNamespace(lines=[], number=437, conf={}, table="cp437", byte=ord), private=None, brain=brain)
            m = cloud.Machine(k, "", "")
            m.look()
            return p, lambda: m.key(dict(text="Anna"), dict(boxes=[dict(key="name", at=box)]), "name")

        p, act = typing(lambda p, key: p.write(key))
        self.assertEqual((act(), p.letters()), (True, "Anna"))

        def away(p, key):
            p.cursor_at = (11, 5)

        def over(p, key):
            p.write(key)
            p.put_words(20, 5, "N-New  D-Delete")
        for react in (away, over, lambda p, key: None):
            p, act = typing(react)
            with self.assertRaises(cloud.Stuck):
                act()
            self.assertEqual(p.letters(), "A")


class Results(unittest.TestCase):
    """The table takes only reports of one commit, of one driver, and with numbers that can be."""

    COMMIT, DRIVER = "a" * 40, "b" * 40

    def table(self, cloud=None, script=3, **more):
        code = dict(commit=self.COMMIT, changed=False)
        map = dict(formId="f")
        t = dict(state="saved", openedAgain=True, lookedUp=True)
        report = dict(program="sccv", published=True, code=code, shas=dict(map=learn.digest(map)), tries=[dict(t, part=p) for p in ("test", "unseen") for _ in range(5)], copies=9, controlVisits=1, seconds=7, given=dict(allowed=dict(looks=3)))
        said = dict(map=learn.digest(map), learner=code, driver=self.DRIVER, usable=True, given=[])
        with tempfile.TemporaryDirectory() as d:
            top = pathlib.Path(d)
            (top / "sccv").mkdir(), (top / "COMMIT").write_text(self.COMMIT + "\n"), (top / "DRIVER").write_text(self.DRIVER)
            (top / "sccv/by-script").write_text(str(script))
            for name, data in dict(report=report | more, map=map, cloud=said | (cloud or {})).items():
                (top / f"sccv/{name}.json").write_text(json.dumps(data))
            return results.table(top)

    def test_the_numbers_of_one_round(self):
        got = self.table()
        self.assertIn("| sccv | yes | 5 of 5 | 5 of 5 | yes | 9 | 1 | 7 | 3 | 3 |", got)
        self.assertEqual(got[-1], "Not run on this commit: alankar, camera3, dhpos, signa, chessclub, own-club, own-boats.")

    def test_what_is_from_another_round_stops_the_table(self):
        """Red before: a report of another commit, a typist with another driver, and 11 scripted answers to 3 questions all gave a line."""
        other = dict(commit="c" * 40, changed=False)
        for more in (dict(code=None), dict(code=other), dict(code=dict(commit=self.COMMIT, changed=True)), dict(cloud=dict(driver="c" * 40)), dict(cloud=dict(learner=other)),
                     dict(cloud=dict(map="x")), dict(script=11), dict(program="signa")):
            with self.assertRaises(SystemExit, msg=more), contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
                self.table(**more)


if __name__ == "__main__":
    unittest.main()
