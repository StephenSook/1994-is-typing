"""Whole little programs, drawn here, played against the real gate in Rust and the real hands. No emulator is needed.

    cargo build -p finder && python3 -B learn/test_screens.py

`cargo test -p finder` runs it too, with the gate that it just built. Each program notes every key with the screen that it had when the
key came. So a test can say: this letter never came while that menu stood there.
"""
import contextlib, io, json, os, pathlib, subprocess, sys, tempfile, types, unittest, unittest.mock

sys.path[:0] = [str(pathlib.Path(__file__).resolve().parent), str(pathlib.Path(__file__).resolve().parents[1] / "spikes/2a")]
import box as outside
import allow, follow, hands, learn, one
from allow import Allowed
from out import Out
from walk import Walk

PLAIN, LIT = 0x07, 0x70
NAMES = {code: name for name, code in hands.KEYS.items()}


class Program:
    """A screen, a cursor, and `react`: what the program does with one key. `later` changes the screen after so many looks at it."""

    gap = 0

    def __init__(self, lines, lit=(), cursor=(24, 0), react=None):
        self.got, self.changes, self.looks, self.later, self.react = [], [], 0, None, react or Program.write
        self.draw(lines, lit, cursor)

    def draw(self, lines, lit=(), cursor=None):
        self.cells, self.colours = bytearray(b" " * 2000), bytearray([PLAIN]) * 2000
        for row, col, words in lines:
            self.put_words(row, col, words)
        for row, col, n in lit:
            self.light(row, col, n)
        self.cursor_at = cursor or self.cursor_at

    def put_words(self, row, col, words):
        self.cells[row * 80 + col : row * 80 + col + len(words)] = words.encode("cp437")

    def light(self, row, col, n, colour=LIT):
        self.colours[row * 80 + col : row * 80 + col + n] = bytes([colour]) * n

    def write(self, key):
        """A plain box: letters go in at the cursor, Backspace and Delete take away, Right and Left walk."""
        row, col = self.cursor_at
        if len(key) == 1:
            self.put_words(row, col, key)
            self.cursor_at = (row, col + 1)
        elif key == "Right":
            self.cursor_at = (row, col + 1)
        elif key == "Left":
            self.cursor_at = (row, col - 1)

    def text(self):
        return "\n".join(self.cells[r * 80 : r * 80 + 80].decode("cp437").rstrip() for r in range(25))

    def wrote(self, name="A.DBF"):
        self.changes.append(name)

    # ---- what the hands use ----
    def frame(self):
        self.looks += 1
        if self.later and self.looks >= self.later[0]:
            act, self.later = self.later[1], None
            act(self)
        return dict(mode=3, page=0, rows=25, cols=80, cells=bytes(self.cells), colours=bytes(self.colours), cursor=list(self.cursor_at))

    def cursor(self):
        return tuple(self.cursor_at)

    def push(self, codes):
        for scan, byte in codes:
            key = NAMES.get((scan, byte)) or bytes([byte]).decode("cp437")
            self.got.append((key, self.text()))
            self.react(self, key)

    def drained(self, limit=0):
        return True

    def put(self, code, same):
        """The held way: the program stands still while the screen is compared, and the key goes in before it moves on."""
        if not same(self.frame()):
            return "moved"
        self.push([code])
        return "taken"

    def keys(self):
        return [k for k, _ in self.got]

    def letters(self):
        return "".join(k for k in self.keys() if len(k) == 1)

    def came_on(self, words):
        """The keys that came while these words stood on the screen."""
        return [k for k, seen in self.got if words in seen]


class InProcess(hands.Hands):
    """The real hands without a container. The files that changed are what the program says."""

    program = None

    def __init__(self, folder, out, private):
        super().__init__()
        self.p = InProcess.program

    def start(self, **_):
        return {}

    def stat(self):
        self.changes = [[n, 0] for n in self.p.changes]

    def contents(self):
        now = self.p.holds() if hasattr(self.p, "holds") else {n: "other" for n in self.p.changes}
        return dict(first={"A.DBF": "one"}, now={"A.DBF": "one"} | now)

    def __call__(self, do, **more):
        return json.loads(json.dumps(getattr(self, do)(**json.loads(json.dumps(more)))))

    def keep(self, name):
        return dict(changes=self.changes, keys=len(self.p.got))

    def close(self):
        pass


class Given(Allowed):
    """`look`: what a person said about the keys of one screen."""

    def look(self, screen, said):
        self.all[screen]["keys"].update(said)
        self.all[screen]["asked"] += 1


class Way(Given):
    """Somebody who says yes to every key but F2, and F2 is asked for behind the way."""

    def ask(self, want, keys, whole=None):
        super().ask(want, keys, whole)
        if keys[0] != "F2":
            self.look(want["screen"], {keys[0]: True})
        return keys[0] != "F2"


class Nobody(Allowed):
    """Nobody sits there. It counts who would have been asked."""

    def __init__(self):
        super().__init__()
        self.asked = []

    def ask(self, want, keys, whole=None):
        self.asked.append((want["screen"], keys[0], want["labels"]))
        return False


class Reads(Allowed):
    """Somebody who reads the whole screen and says yes only while these words stand there."""

    def __init__(self, words):
        super().__init__()
        self.words = words

    def ask(self, want, keys, whole):
        yes = self.words in "\n".join(whole[0])
        self.all.setdefault(want["screen"], dict(clocks=want["clocks"], keys={}))["keys"][keys[0]] = yes
        return yes


class Anybody(Nobody):
    """Somebody who says yes to every key. For the tests that are about something else."""

    def ask(self, want, keys, whole=None):
        super().ask(want, keys)
        self.all.setdefault(want["screen"], dict(clocks=want["clocks"], keys={}))["keys"][keys[0]] = True
        return True


def setup(**more):
    return types.SimpleNamespace(**{**dict(folder="", home="", lines=[], number=437, table="cp437", conf={}, idle=[], start=[], menu=[], quiet=0, seed=1, told=[], allowed=Anybody(), visits=[], tries=(), gaps=[], secret=set(), texts={}, private=Out(one.Brain),
                                           byte=lambda ch: ch.encode("cp437")[0]), **more})


class Case(unittest.TestCase):
    def setUp(self):
        self.real, one.Hands = one.Hands, InProcess
        self.addCleanup(setattr, one, "PAUSE", one.PAUSE)
        one.PAUSE = 0  # the programs here count looks and no seconds
        self.top = tempfile.TemporaryDirectory()
        self.addCleanup(self.top.cleanup)
        self.n = 0

    def tearDown(self):
        one.Hands = self.real

    def out(self):
        self.n += 1
        got = pathlib.Path(self.top.name) / str(self.n)
        got.mkdir()
        return got

    def copy(self, program, opened=True, kind=one.Copy, more=(), **setup_more):
        InProcess.program = program
        s = setup(home=self.top.name, folder=self.top.name, **setup_more)
        for text in s.texts.values():
            s.private.hold(text)
        c = kind(s, self.out(), *more)
        self.addCleanup(c.__exit__), self.addCleanup(s.private.close)
        c.still(0)
        if opened:
            c.opened = [c.f]
        return c

    def stops(self, act):
        with self.assertRaises((one.Stuck, one.Danger, follow.Stop)):
            act()


class Memory(hands.Patient):
    """The real way to put a key in, with a file as the memory of the old computer. `turns`: what the program does each time it may run."""

    def __init__(self, path, turns):
        path.write_bytes(bytes(1 << 20))
        self.mem, self.ram, self.video, self.turns = os.open(path, os.O_RDWR), 0, 0xB8000, list(turns)
        for at, what in ((0x449, b"\3"), (0x44A, b"\x50\0"), (0x484, b"\x18"), (0x480, b"\x1e\0\x3e\0"), (0x41A, b"\x1e\0\x1e\0"), (0xB8000, b" \7" * 2000)):
            os.pwrite(self.mem, what, at)

    def read(self, at, size, tries=4):
        return os.pread(self.mem, size, at)

    @contextlib.contextmanager
    def held(self):
        yield
        if self.turns:
            self.turns.pop(0)(self)

    def draw(self, words):
        os.pwrite(self.mem, b"".join(bytes([b, 7]) for b in words.encode()), 0xB8000)

    def take(self):
        os.pwrite(self.mem, self.read(0x41C, 2), 0x41A)

    def waits(self):
        """Is a key in the ring?"""
        ring = self.read(0x41A, 4)
        return ring[:2] != ring[2:]


class Held(unittest.TestCase):
    def put(self, *turns, drawn=""):
        with tempfile.TemporaryDirectory() as top:
            m = Memory(pathlib.Path(top) / "memory", turns)
            seen = m.held_frame()
            m.draw(drawn)
            said = m.put((30, 65), lambda f: f == seen, limit=0.05)
            got = said, m.waits(), m.read(0x41E, 2)
            os.close(m.mem)
            return got

    def test_a_key_goes_in_and_the_program_takes_it(self):
        self.assertEqual(self.put(lambda m: None, Memory.take), ("taken", False, b"A\x1e"))

    def test_no_key_goes_in_on_another_screen(self):
        self.assertEqual(self.put(drawn="Delete all"), ("moved", False, b"\0\0"))

    def test_a_key_that_waits_is_taken_back_when_the_screen_changes(self):
        self.assertEqual(self.put(lambda m: None, lambda m: m.draw("Delete all"), Memory.take)[:2], ("moved", False))

    def test_a_key_that_nobody_wants_is_taken_back(self):
        self.assertEqual(self.put()[:2], ("left", False))


BOX = [9, 16, 8]
LONG = "A program of a shop that does not exist. It is here for this one test only."  # nobody waits for more of its first screen


class Letters(Case):
    """Findings 1 to 7 of the second review."""

    def test_the_third_letter_never_meets_a_menu(self):
        def react(p, key):
            p.write(key)
            if key == "B":
                p.put_words(9, 16, "Delete")
                p.cursor_at = (9, 16)

        p = Program([(9, 5, "Name")], [BOX], (9, 16), react)
        c = self.copy(p)
        c.begin(BOX)
        try:
            c.type(BOX, "ABD")
        except (one.Stuck, one.Danger):
            pass
        self.assertEqual(p.letters(), "AB")

    def test_no_letter_lands_on_a_screen_that_came_later(self):
        for look in range(1, 400):
            def late(p):
                p.put_words(9, 16, "Delete")
            p = Program([(9, 5, "Name")], [BOX], (9, 16))
            c = self.copy(p)
            c.begin(BOX)
            p.looks, p.later = 0, (look, late)
            try:
                c.type(BOX, "DDD")
            except (one.Stuck, one.Danger):
                pass
            self.assertEqual([k for k in p.came_on("Delete") if len(k) == 1], [], f"it came with look {look}")
            if p.later:
                return self.assertGreater(look, 3)
        self.fail("the screen never came too late, so not every look was tried")

    def test_moving_cells_hide_no_question(self):
        p = Program([(9, 0, "Code")], [[9, 16, 1]], (9, 16))
        c = self.copy(p, idle=list(range(9 * 80, 9 * 80 + 13)))
        c.begin([9, 16, 1])
        seen = c.f["whole"]
        p.put_words(9, 0, "Delete? (Y/N)")
        got = c.hands("key", byte=ord("Y"), seen=seen)
        self.assertEqual((got.get("moved"), p.keys()), (True, []))

    def test_a_digit_of_a_clock_is_a_change_too(self):
        """"2. Delete" can come out of a clock, and the 2 is a key. So the place of a clock is compared like every other place."""
        p = Program([(0, 70, "10:20:31"), (9, 5, "Name")], [BOX], (9, 16))
        c = self.copy(p, idle=[76, 77])
        for do, more in (("key", dict(name="Enter")), ("letter", dict(byte=65))):
            p.put_words(0, 77, "1")
            c.still(0)
            p.put_words(0, 77, "2")
            self.assertEqual((c.hands(do, seen=c.f["whole"], **more).get("moved"), p.keys()), (True, []), do)

    def test_a_clock_still_ticks(self):
        p = Program([(0, 70, "10:20:30"), (9, 5, "Name")], [BOX], (9, 16))
        c = self.copy(p, idle=[76, 77])
        c.begin(BOX)

        def tick(p):
            p.put_words(0, 76, f"{(p.looks * 7) % 60:02d}")
            p.later = (p.looks + 9, tick)
        p.later = (1, tick)
        self.assertEqual((c.type(BOX, "Anna")["typed"], p.letters()), (4, "Anna"))

    def test_emptying_stops_when_the_box_becomes_a_list(self):
        def react(p, key):
            if key == "Delete":
                p.put_words(23, 0, "DEL-Delete record")
            elif key == "Backspace":
                p.put_words(23, 0, "")

        p = Program([(9, 5, "Name"), (9, 16, "1234")], [[9, 16, 4]], (9, 16), react)
        c = self.copy(p)
        c.begin([9, 16, 4])
        c.ours[(9, 16, 4)] = b"1234"
        try:
            c.clear([9, 16, 4])
        except (one.Stuck, one.Danger):
            pass
        self.assertEqual(p.came_on("DEL-Delete"), [])

    def test_emptying_proves_the_box_again_on_a_new_screen(self):
        p = Program([(9, 5, "Name"), (9, 16, "1234")], [[9, 16, 4]], (9, 16), lambda p, key: None)
        c = self.copy(p)
        c.begin([9, 16, 4])
        c.ours[(9, 16, 4)] = b"1234"

        def late(p):
            p.put_words(9, 16, "View")
            p.put_words(10, 16, "Edit")
        for look in range(1, 25):
            p.put_words(9, 16, "1234"), p.put_words(10, 16, "    "), p.got.clear()
            c.f, c.opened = c.still(0), [c.f]
            c.ours[(9, 16, 4)] = b"1234"
            p.looks, p.later = 0, (look, late)
            try:
                c.clear([9, 16, 4])
            except (one.Stuck, one.Danger):
                pass
            self.assertEqual([k for k in p.came_on("View") if k not in ("Right", "Left")], [], f"it came with look {look}")

    MAP = dict(boxes=[dict(key="last_name", at=[9, 16, 4], column="LAST", required=True, maxBytes=4, letters="as_typed", readBack="trimmed", screen="main")], maskedCells=[], startKeys=[], pathKeys=[],
               endKeys=[], leaveKeys=[], afterSaveAnswers=[], keyColumn="LAST", openRow=dict(by="key", keys=[]))

    def test_an_empty_box_that_became_a_menu_line_gets_no_enter(self):
        for look in range(1, 25):
            p = Program([(9, 5, "Name")], [[9, 16, 4]], (9, 16))
            c = self.copy(p, kind=follow.Typist, more=(self.MAP,))

            def late(p):
                p.put_words(9, 16, "View")
            p.looks, p.later = 0, (look, late)
            try:
                c.fill_box(self.MAP["boxes"][0], "", False)
            except (one.Stuck, one.Danger, follow.Stop):
                pass
            self.assertEqual([k for k in p.came_on("View") if k == "Enter"], [], f"it came with look {look}")

    def test_what_stays_after_the_save_is_seen(self):
        """The form goes away, or it stays, or another window with boxes of its own comes."""
        m = dict(self.MAP, expectTitle=dict(row=5, col=20, text="Customers"))
        form, values = [(5, 20, "Customers"), (9, 5, "Name"), (9, 16, "Anna")], {"last_name": "Anna"}
        p = Program(form, [[9, 16, 4]], (9, 16))
        c = self.copy(p, kind=follow.Typist, more=(m,))
        c.form, c.opened = c.f, [c.f]

        def after(lines, lit, cursor, **more):
            p.draw(lines, lit, cursor)
            c.still(0)
            c.map = dict(m, **more)
            return c.stays(values)

        self.assertEqual(after(form, [[9, 16, 4]], (9, 16)), "", "the form is still there")
        self.assertIsNone(after([(5, 20, "Main menu"), (9, 5, "Customers"), (10, 5, "Cars")], (), (24, 0)))
        menu = [(2, 5, "Suppliers"), (2, 20, "Staff"), (4, 5, "Customers")]
        p.draw(menu, [[4, 5, 12]], (4, 5))
        c.still(0)
        c.way = [c.f]
        self.assertIsNone(after(menu, [[4, 5, 12]], (4, 5)), "red before: the lit line of the menu before the form was a window")
        second = [(5, 20, "Customers"), (8, 10, "\u250c" + "\u2500" * 12 + " Car groups " + "\u2500" * 12 + "\u2510"), (12, 12, "Number:")]
        self.assertEqual(after(second, [[12, 20, 6]], (12, 20)), "the window 'Car groups'")
        self.assertEqual(after(second, (), (12, 20)), "the window 'Car groups'", "red before: no box is lit in it")
        over = [(5, 20, "Customers"), (8, 10, "\u250c" + "\u2500" * 12 + " Car groups " + "\u2500" * 12 + "\u2510"), (9, 11, "Number:")]
        self.assertEqual(after(over, [[9, 16, 4]], (9, 16)), "the window 'Car groups'", "red before: its cursor stands where the form has a box")
        self.assertEqual(after(form[:2], [[9, 16, 4]], (9, 16)), "", "the form came back empty")
        self.assertEqual(after([*second, (24, 2, "Go on (Y/N)?")], (), (24, 15)), "a question")
        self.assertIsNone(after(second, [[12, 20, 6]], (12, 20), expectTitle=None), "before the title is known nothing is said")

    def test_two_questions_that_take_turns_end(self):
        """Red before: neither came three times one after the other, so the copy went on until the container ended."""
        words = ["Print it (Y/N)", "Sort it (Y/N)"]
        p = Program([(9, 5, words[0])], (), (9, 30), lambda p, key: p.put_words(9, 5, words[len(p.got) % 2].ljust(20)))
        answers = [dict(whenShown=w, press=[dict(key="Enter")]) for w in words]
        c = self.copy(p, kind=follow.Typist, more=(dict(self.MAP, afterSaveAnswers=answers),))

        def act():
            for _ in range(50):
                c.ask_nothing()
        with self.assertRaisesRegex(follow.Stop, "does not go away"):
            act()
        self.assertEqual(len(p.got), 6)

    def test_an_answer_goes_to_no_other_question(self):
        """Red before: the yes to the first question went in when another one had come in its place. Red again later: two rows above the
        question the screen changed from Print to Erase, and the answer did not know it."""
        press = [dict(text="Y")]
        for how, row, first, other, asks in ((how, *rest) for how in ("learner", "map") for rest in (
                (9, "Print it (Y/N)?", "Erase it (Y/N)?", "Print it (Y/N)?"), (7, "Print all records", "Erase all records", "Proceed (Y/N)?"))):
            sent = 0
            for look in (1, 30, 60, *range(70, 92, 3)):  # the key goes in at about the 75th look
                p = Program([(row, 5, first), (9, 5, asks)], (), (9, 21), lambda p, key: None)
                more = (dict(self.MAP, afterSaveAnswers=[dict(whenShown=asks, press=press)]),)
                c = self.copy(p, kind=follow.Typist, more=more, allowed=Reads(first), told=[dict(question=asks, answer="Y")])
                p.looks, p.later = 0, (look, lambda p, row=row, other=other: p.put_words(row, 5, other))
                with contextlib.suppress(one.Stuck, one.Danger, follow.Stop):
                    c.answer(c.look()["asks"]) if how == "learner" else c.ask_nothing()
                self.assertEqual(p.came_on(other), [], f"{how}, look {look}")
                sent += len(p.came_on(first))
            self.assertGreater(sent, 0, "the question itself does get its answer")

    def test_a_given_letter_never_answers_a_question_by_itself(self):
        """Red before: the letter for a menu was the answer to a question that came in place of the menu, and nobody was asked. Also when a
        person had named that letter for the question."""
        text = "Erase all records / Proceed (Y/N)?"
        for told in ([], [dict(question=text, answer="Y")]):
            for who, sent in ((Nobody, []), (Anybody, ["Y"])):
                p = Program([(9, 5, "Erase all records"), (10, 5, "Proceed (Y/N)?")], (), (10, 20), lambda p, key: None)
                c = self.copy(p, opened=False, told=told, allowed=who())
                self.assertEqual(c.look()["asks"]["text"], text)
                with contextlib.suppress(one.Stuck, one.Danger):
                    c.go(["=Y"])
                self.assertEqual((p.keys(), len(c.s.allowed.asked)), (sent, 1))

    def test_a_yes_for_the_empty_form_is_none_for_a_saved_record(self):
        """Red before: both looks may change no file, and the step was made from that. So one yes did for both."""
        steps = []

        class Sees(Nobody):
            def ask(self, want, keys, whole=None):
                steps.append(want["step"])

        def program():
            return Program([(1, 0, LONG), (24, 0, "INS-insert  ESC-quit")], (), (9, 20), lambda p, key: None)
        for act in ("opened", "again"):
            InProcess.program = program()
            s = setup(home=self.top.name, folder=self.top.name, menu=[], allowed=Sees())
            self.addCleanup(s.private.close)
            if act == "opened":
                me = learn.Learner.__new__(learn.Learner)
                me.s, me.private = s, Out(one.Brain)
                me.say, me.new, me.each = lambda *_: None, lambda _: self.out(), lambda todo: [do(*more) for do, *more in todo]
                with self.assertRaises(one.NotLearned):
                    me.opened()
            else:
                map = dict(boxes=[], keyColumn="A", startKeys=[], openRow=dict(by="key", keys=[dict(press=dict(key="Insert"))]), endKeys=[], afterSaveAnswers=[], maskedCells=[])
                self.assertIn("nobody allowed", follow.open_again(s, map, {}, self.out(), None)["stop"])
        self.assertEqual([*dict.fromkeys(steps)], ["the way to the form", "a look at a saved record"])

    def test_an_answer_on_the_way_is_no_key_of_the_map(self):
        """Red before: the answer stood among the keys to the form, and a copy that played them typed it into another question."""
        first, other = "Print it (Y/N)?", "Erase it (Y/N)?"

        def react(p, key):
            if key == "Enter":
                p.draw([(9, 5, first)], (), (9, 21))
            elif key == "Y":
                p.draw([(1, 5, "The form")], (), (1, 20))

        told = [dict(question=first, answer="Y")]
        p = Program([(1, 5, "Menu")], (), (1, 20), react)
        c = self.copy(p, told=told)
        c.go(["Enter", "F2"])
        self.assertEqual(p.keys(), ["Enter", "Y", "F2"])
        path = [dict(press=dict(text=s[1:]) if s.startswith("=") else dict(key=s)) for s, _ in c.steps]
        sent = 0
        for look in range(1, 30):
            p = Program([(1, 5, "Menu")], (), (1, 20), react)
            c = self.copy(p, kind=follow.Typist, more=(dict(self.MAP, pathKeys=path),), told=told)
            p.looks, p.later = 0, (look, lambda p, first=first, other=other: first in p.text() and p.put_words(9, 5, other))
            with contextlib.suppress(one.Stuck, one.Danger, follow.Stop):
                c.play("pathKeys")
            self.assertNotIn("Y", p.came_on(other), f"look {look}")
            sent += p.came_on(first).count("Y")
        self.assertGreater(sent, 0, "the question itself does get its answer")
        self.assertEqual([s["press"] for s in path], [dict(key="Enter"), dict(key="F2")])

    def test_a_clock_is_no_box_to_pass_with_enter(self):
        """The cells that move stand in the map beside the boxes that are left alone."""
        p = Program([(9, 5, "Name"), (12, 5, "View"), (13, 5, "Edit")], [[12, 5, 4]], (12, 5), lambda p, key: None)
        c = self.copy(p, kind=follow.Typist, more=(dict(self.MAP, maskedCells=[[12, 5, 4]]),))
        self.stops(lambda: c.fill({"last_name": "Anna"}))
        self.assertNotIn("Enter", p.keys())

    MENU = [(1, 5, LONG), (4, 5, "A. Add"), (5, 5, "D. Delete all"), (9, 5, "Choice:")]

    def test_a_value_of_the_record_never_goes_into_a_menu(self):
        for box in ([9, 16, 1], [9, 16, 4]):
            p = Program(self.MENU, [box], (9, 16), lambda p, key: None)
            InProcess.program = p
            m = dict(self.MAP, openRow=dict(by="key", keys=[dict(press=dict(text="{last_name}"))]))
            got = follow.open_again(setup(home=self.top.name, folder=self.top.name), m, {"last_name": "D"}, self.out(), None)
            self.assertEqual((p.letters(), got["last"]), ("", None), box)

    def test_the_longest_moment_counts_while_a_record_is_opened_again_too(self):
        p = Program([(1, 5, LONG), (9, 5, "Boats")], (), (20, 0), lambda p, key: None)
        p.gap, InProcess.program = 0.25, p
        s = setup(home=self.top.name, folder=self.top.name)
        follow.open_again(s, dict(self.MAP, openRow=dict(by="last", keys=[dict(press=dict(key="End"))])), {"last_name": "D"}, self.out(), None)
        self.assertEqual((p.keys(), max(s.gaps)), (["End"], 0.25))

    def test_the_key_of_the_record_never_goes_into_a_menu(self):
        p = Program(self.MENU, [[9, 16, 4]], (9, 16), lambda p, key: None)
        InProcess.program = p
        blank = Program([(9, 5, "Name")], [[9, 16, 4]], (9, 16)).frame()
        form = dict(rows=25, cursor=[9, 16], cells=blank["cells"].hex(), colours=blank["colours"].hex(), changes=0)
        follow.open_again(setup(home=self.top.name, folder=self.top.name), self.MAP, {"last_name": "D"}, self.out(), form)
        self.assertEqual(p.letters(), "")

    def test_words_of_the_program_are_never_ours(self):
        def react(p, key):
            if key == "X":
                p.put_words(9, 16, "View")
                p.put_words(10, 16, "Delete")

        p = Program([(9, 5, "Name")], [BOX], (9, 16), react)
        c = self.copy(p)
        c.begin(BOX)
        try:
            c.type(BOX, "X")
        except (one.Stuck, one.Danger):
            pass
        c.still(0)
        self.stops(lambda: c.prove(BOX))

    def test_the_learner_never_invents_a_word_for_a_menu(self):
        p = Program([(4, 5, "A. Add"), (5, 5, "O. Delete all"), (9, 5, "Choice:")], [[9, 16, 4]], (9, 16), lambda p, key: None)
        try:
            Walk().run(self.copy(p))
        except (one.Stuck, one.Danger):
            pass
        self.assertEqual(p.letters(), "")


class Keys(Case):
    def test_only_arrows_and_tab_go_in_without_a_yes(self):
        """The words of a screen decide nothing, so an empty screen and a dangerous one are the same to the gate."""
        self.assertGreater(len(hands.KEYS), 25)
        for line in ("", "F1=Help  Delete <Enter>", "F2=Save"):
            program = Program([(3, 5, "Name:"), (23, 4, line)])
            c = self.copy(program, allowed=Nobody())
            for key in hands.KEYS:
                if key in ("Up", "Down", "Left", "Right", "Tab"):
                    self.assertIsNone(c._gate({"key": key}, key), (key, line))
                else:
                    with self.assertRaises(one.Danger, msg=(key, line)):
                        c._gate({"key": key}, key)
            self.assertEqual({k for _, k, _ in c.s.allowed.asked}, set(hands.KEYS) - {"Up", "Down", "Left", "Right", "Tab", "Delete"})

    def test_a_person_allows_one_key_on_one_screen(self):
        p = Program([(3, 5, "Name:"), (23, 4, "F2 Delete")])
        given = Given()
        c = self.copy(p, allowed=given)
        for key in ("Enter", "F2"):
            with self.assertRaises(one.Danger):
                c.press(key)
        [(screen, asked)] = given.all.items()
        self.assertEqual((asked["keys"], asked["labels"]), (dict(Enter=None, F2=None), ["F2 Delete"]))
        given.look(screen, {"Enter": True}), given.look(screen, {"F2": False})
        c = self.copy(p, allowed=given)
        c.press("Enter")
        with self.assertRaises(one.Danger):
            c.press("F2")
        p.put_words(23, 4, "F2 Delete all")
        c.still(0)
        with self.assertRaises(one.Danger, msg="one letter more is another screen"):
            c.press("Enter")
        self.assertEqual((p.keys(), given.count()), (["Enter"], dict(looks=2, yes=1, no=1, open=1)))

    def test_a_key_given_in_advance_needs_its_own_yes_on_its_screen(self):
        """Red before: a key of --start or --menu went in by itself, also at `Erase all records?`, and the yes of a person for such a letter
        ended in a RecursionError, because it stood there under another name."""
        play = lambda c: c.play("pathKeys")
        for line in ("Erase all records?", "Erase all records? Y/N", "Erase all records (Y/N)?", "Y. Customers  N. Quit"):
            for given in ("=Y", "Enter"):
                for answer, sent in (("no", []), ("yes", ["Y" if given == "=Y" else given])):
                    for again in (False, True):  # the first time, and as a key of the map in a later copy
                        texts = {}
                        steps = one.placeholders("menu", [given], texts)
                        p = Program([(1, 5, "The shop"), (10, 5, line)], (), (10, 40), lambda p, key: p.put_words(20, 5, "Gone"))
                        asked = []
                        with unittest.mock.patch.object(allow, "at_terminal", lambda one, whole, out: asked.append("\n".join(whole[0])) or dict.fromkeys(allow.items(one), answer == "yes")):
                            c = self.copy(p, opened=False, allowed=Allowed(), texts=texts, **(dict(kind=follow.Typist, more=(dict(Letters.MAP, pathKeys=learn.steps_of(steps)),)) if again else {}))
                            with contextlib.suppress(one.Stuck, one.Danger):
                                play(c) if again else c.go(steps)
                        self.assertEqual((p.keys(), len(asked)), (sent, 1), (line, given, answer, again))
                        self.assertIn(line, asked[0], "the person saw the screen that the key goes into")

    def ticking(self, more=lambda p: None):
        """A menu with a clock that goes on by itself and takes the cursor along."""
        def tick(p):
            p.seconds += 1
            p.put_words(1, 2, f"1:03:{10 + p.seconds % 50}am")
            p.cursor_at = [(1, 4), (p.row, 5)][p.seconds % 2]
            more(p)
            p.later = (p.looks + 9, tick)

        p = Program([(1, 2, "1:03:10am"), (9, 5, "3. Files"), (11, 5, "5. Void")], (), (1, 4), lambda p, key: None)
        p.seconds, p.row, p.later = 0, 9, (1, tick)
        return p, Given()

    def test_a_yes_holds_while_a_clock_ticks(self):
        """The clock goes on while the person thinks and after that, and it is still one question."""
        p, given = self.ticking()
        for _ in range(2):
            with self.assertRaises(one.Danger):
                self.copy(p, allowed=given).press("F3")
        [(screen, asked)] = given.all.items()
        given.look(screen, {"F3": True})
        for _ in range(2):
            self.copy(p, allowed=given).press("F3")
        self.assertEqual((p.keys(), len(given.all)), (["F3", "F3"], 1))

    def test_the_chosen_line_counts_while_a_clock_ticks(self):
        """Only the cursor shows the chosen line, and the clock takes it along every second. A yes for one line is none for the next."""
        p, given = self.ticking()
        p.react = lambda p, key: key == "Down" and setattr(p, "row", 11)
        p.row = 9
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.press("Enter")
        [(screen, _)] = given.all.items()
        given.look(screen, {"Enter": True})
        c.press("Down")
        with self.assertRaises(one.Danger):
            c.press("Enter")
        self.assertEqual((p.keys(), len(given.all)), (["Down"], 2))

    def test_what_moved_while_a_person_was_asked_is_forgotten(self):
        p, given = self.ticking()
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.press("F3")
        self.assertEqual(c.idle, set())

    def test_nobody_is_asked_about_a_screen_that_does_not_stand_still(self):
        """An amount that runs is no clock."""
        p, given = self.ticking(lambda p: p.put_words(13, 5, f"Total {p.seconds % 10}"))
        with self.assertRaisesRegex(one.Danger, "does not stand still"):
            self.copy(p, allowed=given).press("F3")
        self.assertEqual((p.keys(), given.all), ([], {}))

    def test_nobody_is_asked_while_the_cursor_goes_between_two_lines(self):
        p, given = self.ticking(lambda p: setattr(p, "cursor_at", ([9, 11][p.seconds % 2], 5)))
        with self.assertRaisesRegex(one.Danger, "does not stand still"):
            self.copy(p, allowed=given).press("F3")
        self.assertEqual((p.keys(), given.all), ([], {}))

    def test_the_key_for_a_new_record_is_never_delete(self):
        """The foot line of Alankar. Delete in front of INS-insert is the word of DEL, and it takes the shown record away."""
        p = Program([(8, 2, "Name : SAMPLE"), (24, 3, "F2-print  F4-edit  F7-select DEL-delete  INS-insert   ESC-go to main menu")], (), (8, 73))
        given = Given()
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.add()
        self.assertEqual([list(one["keys"]) for one in given.all.values()], [["Insert"]])

    def test_a_cursor_that_a_key_moved_still_counts(self):
        p = Program([(9, 5, "3. Files"), (10, 5, "5. Void")], (), (9, 4), lambda p, key: setattr(p, "cursor_at", (p.cursor_at[0] + 1, 4)))
        given = Given()
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.press("Enter")
        [(screen, _)] = given.all.items()
        given.look(screen, {"Enter": True})
        c.press("Down")
        with self.assertRaises(one.Danger):
            c.press("Enter")
        self.assertEqual(p.keys(), ["Down"])

    def written(self, c=None):
        """Every file that the learner wrote, without one exception."""
        return {str(p): p.read_text("utf8") for p in pathlib.Path(self.top.name).rglob("*") if p.is_file()}

    def hides(self, given, start, secret, react, lines, parts):
        """Types the text on the way, which somebody allowed, and then asks for a key on the screen that came. No part of the text may stand in any file."""
        p = Program(lines, [[3, 15, 12]], (3, 15), react)
        c = self.copy(p, opened=False, allowed=given, start=start, texts={"start-1": secret})
        with self.assertRaises(one.Danger):
            c.go(start)
            c.press("F2")
        c.note("stopped", why=f"waited for {secret}")
        all = self.written()
        self.assertTrue(all)
        for name, text in all.items():
            for part in parts:
                self.assertNotIn(part.lower(), text.lower(), name)
        return p, [one for one in given.all.values()]

    def test_what_a_person_typed_stands_in_no_file(self):
        """In a box that shows it, in a box that hides it, and beside both: in capitals, cut off, and inside another word."""
        def shows(p, key):
            if key == "Enter":
                return p.draw([(3, 5, "Password:"), (3, 15, "hunter2x"), (9, 5, "WELCOME HUNTER2X"), (10, 5, "User hunte"), (11, 5, "(ter2x)"), (12, 5, "me=Hunter2x!"), (20, 5, "Delete")], (), (9, 21))
            p.write(key)

        def stars(p, key):
            if key == "Enter":
                return p.draw([(3, 5, "Password:"), (3, 15, "ABCDEFGH"), (20, 5, "Delete")], (), (3, 23))
            row, col = p.cursor_at
            p.put_words(row, col, "*")
            p.cursor_at = (row, col + 1)

        for react, parts in ((shows, ("hunte", "ter2x")), (stars, ("hunter2x", "ABCDEFG"))):
            given = Way()
            _, asked = self.hides(given, ["={start-1}", "Enter"], "hunter2x", react, [(3, 5, "Password:")], parts)
            self.assertEqual(asked[-1]["keys"], dict(F2=None))
            self.assertEqual(asked[-1]["labels"], ["Delete"])

    def test_a_text_needs_a_place_with_edges(self):
        """Red before: without edges the whole rest of the line counted as the place, and a text ran on into the next one."""
        for text, lit, sent in (("hunter2x", (), ""), ("hunter2x", [[3, 15, 12]], "hunter2x"), ("hunter2x", [[3, 15, 4]], "hunt")):
            p = Program([(3, 5, "Password:")], lit, (3, 15))
            c = self.copy(p, opened=False, texts={"start-1": text})
            with contextlib.suppress(one.Stuck, one.Danger):
                c.go(["={start-1}"])
            self.assertEqual(p.letters(), sent, lit)

    def test_a_letter_of_a_person_has_only_its_name(self):
        """One letter as a command. The question about it and every file have only its name."""
        lines = [(3, 5, "Your secret choice:"), (20, 5, "Delete")]
        start, texts = ["={start-1}"], {"start-1": "Q"}
        echo = lambda p, key: (p.put_words(3, 25, key), setattr(p, "cursor_at", (3, 26)))
        p, given = Program(lines, (), (3, 25), echo), Given()
        with self.assertRaises(one.Danger):
            self.copy(p, opened=False, allowed=given, texts=texts).go(start)
        [(screen, asked)] = given.all.items()
        self.assertEqual((p.letters(), asked["keys"]), ("", {start[0]: None}))
        given.look(screen, {start[0]: True})
        c = self.copy(p, opened=False, allowed=given, texts=texts)
        c.go(start)
        self.assertEqual(p.letters(), "Q")
        with self.assertRaises(one.Danger):
            c.press("F2")
        for name, text in self.written().items():
            self.assertNotRegex(text, r"(?<![A-Za-z])Q(?![A-Za-z])", name)

    FORM = [(2, 5, "Customers"), (6, 5, "Name"), (8, 5, "Town"), (10, 5, "Street"), (24, 2, "F7-select  DEL-delete")]
    BOXES = [[6, 16, 8], [8, 16, 8], [10, 16, 8]]

    def boxes(self, enter=lambda p, n: None):
        """A form with a dangerous foot line. Enter goes to the next box, and `enter` can do more."""
        def react(p, key):
            row, col = p.cursor_at
            if key == "Enter":
                p.cursor_at = (row + 2, 16)
                enter(p, (row - 6) // 2)
            elif key == "Backspace" and col > 16:
                p.put_words(row, col - 1, " ")
                p.cursor_at = (row, col - 1)
            elif len(key) == 1 or key in ("Left", "Right"):
                p.write(key)

        return Program(self.FORM, self.BOXES, (6, 16), react)

    def through(self, p, given):
        c = self.copy(p, allowed=given)
        for at in self.BOXES:
            c.begin(at)
            c.type(at, "Anna")
            c.clear(at)
            c.type(at, "Bo")
            if at != self.BOXES[-1]:
                c.press("Enter", at=at)
        return c

    @contextlib.contextmanager
    def terminal(self, answer):
        """A person at the terminal: what each look named, and what he said."""
        looks, real = [], (allow.at_terminal, allow.sys)
        allow.sys = types.SimpleNamespace(stdin=types.SimpleNamespace(isatty=lambda: True), stdout=types.SimpleNamespace(isatty=lambda: True))
        def at_terminal(one, whole, out):
            looks.append(allow.items(one))
            return allow.chosen(looks[-1], answer(looks[-1]))

        allow.at_terminal = at_terminal
        try:
            yield looks
        finally:
            allow.at_terminal, allow.sys = real

    def test_the_terminal_shows_all_and_the_file_does_not(self):
        seen, real = [], (allow.at_terminal, allow.sys)
        allow.sys = types.SimpleNamespace(stdin=types.SimpleNamespace(isatty=lambda: True), stdout=types.SimpleNamespace(isatty=lambda: True))
        allow.at_terminal = lambda one, whole, out: seen.append(whole[0][9].strip()) or dict.fromkeys(allow.items(one), allow.items(one) != ["F2"])
        try:
            self.hides(Given(), ["={start-1}", "Enter"], "hunter2x", lambda p, key: p.draw([(9, 5, "hunter2x"), (20, 5, "Delete")], (), (9, 13)) if key == "Enter" else p.write(key), [(3, 5, "Password:")], ("hunte",))
        finally:
            allow.at_terminal, allow.sys = real
        self.assertEqual(seen[-1], "hunter2x")
        self.assertEqual(seen[:-1], [""] * len(seen[:-1]))

    def test_an_old_value_of_the_shop_is_hidden_like_a_text_of_a_person(self):
        p = Program([(3, 5, "Customer:"), (20, 5, "F2 Post")], [[3, 15, 10]], (3, 15))
        given = Given()
        c = self.copy(p, allowed=given, secret={"name"})
        c.begin([3, 15, 10])
        c.type([3, 15, 10], "Marlowe", ours=False)
        with self.assertRaises(one.Danger):
            c.press("F2")
        self.assertIn("Marlowe", p.text())
        for name, text in self.written().items():
            self.assertNotIn("marlo", text.lower(), name)

    def test_nobody_there_is_a_no(self):
        given = Allowed()
        self.assertFalse(given.ask(dict(screen="s", labels=[], clocks=[], step="the form"), ["F1"], ([""], [0, 0])))
        self.assertEqual((given.count(), given.waiting(), given.yes()), (dict(looks=0, yes=0, no=0, open=1), ["F1"], []))

    def test_one_look_settles_the_keys_of_a_form(self):
        """Each key has its own yes, and the yes holds in every box. The letters need none."""
        p, given = self.boxes(), Given()
        with self.terminal(lambda keys: "1 2" if len(keys) > 1 else "no") as looks:
            self.through(p, given)
        self.assertEqual(looks, [["Backspace", "Enter", "End"]])
        self.assertEqual((p.keys().count("Backspace"), p.keys().count("Enter")), (12, 2))
        self.assertEqual(given.count(), dict(looks=1, yes=2, no=1, open=0))

    def test_a_person_takes_one_key_out(self):
        p, given = self.boxes(), Given()
        with self.terminal(lambda keys: "1") as looks, self.assertRaises(one.Danger):
            self.through(p, given)
        self.assertEqual((len(looks), p.keys().count("Enter"), p.keys().count("Backspace")), (1, 0, 4))

    def test_a_yes_ends_when_the_screen_is_another_one(self):
        p, given = self.boxes(lambda p, n: n == 0 and p.put_words(8, 30, "Rome")), Given()
        with self.terminal(lambda keys: "1 2 3") as looks:
            self.through(p, given)
        self.assertEqual(len(looks), 2, "the words beside the box are new, so nothing that was said before counts there")

    def test_only_a_plain_answer_is_a_yes(self):
        keys = ["Backspace", "Enter", "End"]
        got = lambda answer: [k for k, yes in allow.chosen(keys, answer).items() if yes]
        self.assertEqual([got("2"), got("1, 3"), got("02")], [["Enter"], ["Backspace", "End"], ["Enter"]])
        for other in ("", "no", "yes", "all", "yes 2", "4", "0", "-1", "\u00b2"):
            self.assertEqual(got(other), [], other)

    def test_the_question_says_what_the_yes_covers(self):
        said = "\n".join(allow.about(dict(labels=["DEL-delete"], step="the save"), ["Enter"]))
        for words in ("CAREFUL. This screen says: DEL-delete", "press Enter", "exactly this screen", "can save", "only for this step: the save"):
            self.assertIn(words, said)
        self.assertNotIn("CAREFUL", "\n".join(allow.about(dict(labels=[], step="the form"), ["F2", "F3"])))

    def test_delete_is_never_asked_about(self):
        """Backspace does nothing in this box."""
        p, given = self.boxes(), Given()
        react = p.react
        p.react = lambda q, key: None if key == "Backspace" else react(q, key)
        c = self.copy(p, allowed=given)
        with self.terminal(lambda keys: "1 2 3") as looks:
            c.begin(self.BOXES[0])
            c.type(self.BOXES[0], "Anna")
            with contextlib.suppress(one.Stuck, one.Danger, one.Unproven):
                c.clear(self.BOXES[0])
        self.assertNotIn("Delete", sum(looks, []) + p.keys())
        self.assertIn("Backspace", p.keys())

    def test_a_copy_that_only_looks_ends_at_the_first_change(self):
        """Exactly what an empty visit to the form leaves does not count. Red before: then the whole name was free, whatever the file held."""
        for saves, visit, stops in ((False, [], True), (False, [{"A.DBF": "other"}], False), (False, [{"A.DBF": "the day"}], True), (True, [], False)):
            p = Program([(9, 5, "Name")], [BOX], (9, 16), lambda p, key: p.wrote())
            c = self.copy(p, visits=visit)
            c.saves = saves
            if stops:
                with self.assertRaisesRegex(one.Stuck, "A.DBF changed while this copy only looked"):
                    c.press("Down")
            else:
                c.press("Down")
                c.press("Down")

    def test_an_index_that_each_start_builds_again_is_compared_on_the_same_files(self):
        """Red before: the control visits came from the files before the save. With one record more the index is another one, so every look for
        the record ended, and the chess club was not learned. Then the control was read only after leaving, where the chess club writes the
        index once more, so a look at the form still ended."""
        index = lambda records, run=0, left="": {"B.NTX": f"index of {records}, run {run}{left}", "C.NTX": f"list of {records}{left}"}
        form, left = index(2), index(2, 0, " closed")
        for looks, clock, stops in (({}, 0, None), (left, 0, None), (left | {"C.NTX": form["C.NTX"]}, 0, "[BC].NTX"), ({"A.DBF": "one record less"}, 0, "A.DBF"), ({"A.DBF": "a changed record"}, 0, "A.DBF"), ({}, 1, "B.NTX")):
            seen, me = [], learn.Learner.__new__(learn.Learner)
            me.s, me.rewrites, me.controls, me.form_opened = setup(visits=[index(1)] * 2), True, {}, None
            me.new = self.top.name.__add__
            me.visit = lambda out, folder: seen.append((out, folder)) or (None, None, None, [{"A.DBF": "one"} | form, {"A.DBF": "one"} | left], {})

            def look(s, map, values, out, form):
                p = Program([(9, 5, "Name")], [BOX], (9, 16), lambda p, key: p.wrote())
                p.holds = lambda: index(2, clock) | looks
                c = self.copy(p, visits=s.visits)
                c.saves = False
                c.press("Down")
                return "seen"

            with unittest.mock.patch.object(learn, "open_again", look):
                for _ in range(2):
                    if stops:
                        with self.assertRaisesRegex(one.Stuck, f"{stops} changed while this copy only looked"):
                            me.look_at("after", None, None, None)
                    else:
                        self.assertEqual(me.look_at("after", None, None, None), "seen")
            self.assertEqual(seen, [(self.top.name + "control", "after")], "one empty visit for these files, on a copy of its own")

    def test_an_empty_visit_notes_the_files_at_the_form_and_after_leaving(self):
        p = InProcess.program = Program([(1, 0, "=" * 70), (9, 5, "Name")], [BOX], (9, 16), lambda p, key: None)
        p.holds = lambda: {"B.NTX": "closed" if p.got else "open"}
        me = learn.Learner.__new__(learn.Learner)
        me.s = setup(home=self.top.name, folder=self.top.name)
        self.assertEqual([now["B.NTX"] for now in me.visit(self.out())[3]], ["open", "closed"])

    def test_a_file_that_is_written_again_with_the_same_bytes_is_no_change(self):
        """Red before: the cash register of the workshop writes two empty lists of parts again each time it starts, some of its copies
        were thrown away over it, and the program was not learned."""
        p = Program([(9, 5, "Name")], [BOX], (9, 16), lambda p, key: p.wrote())
        looks = [{"A.DBF": "half"}, {}]  # in the middle of the writing, and after it
        p.holds = lambda: looks.pop(0) if looks else {}
        c = self.copy(p)
        c.saves = False
        c.press("Down")
        p.holds = lambda: {"A.DBF": "half"}
        with self.assertRaisesRegex(one.Stuck, "A.DBF changed while this copy only looked"):
            c.press("Down")

    def test_only_another_byte_makes_a_file_another_one(self):
        top = pathlib.Path(self.top.name)
        (top / "a.dbf").write_bytes(b"one")
        was, h, real = hands.contents(top), hands.Hands(), hands.WORK
        h.first, hands.WORK = was, str(top)
        self.addCleanup(setattr, hands, "WORK", real)
        (top / "a.dbf").write_bytes(b"one"), os.utime(top / "a.dbf", (5, 5))
        brain = one.Brain()
        self.addCleanup(brain.close)
        changed = lambda: sorted(brain("strayed", **h.contents(), visits=[]))
        self.assertEqual(changed(), [])
        (top / "a.dbf").write_bytes(b"two"), (top / "b.ntx").write_bytes(b"")
        self.assertEqual(changed(), ["A.DBF", "B.NTX"])
        (top / "a.dbf").rename(top / "b.ntx")
        self.assertEqual(changed(), ["A.DBF", "B.NTX"])



class Run(Case):
    """A whole run of the learner, with everything that it writes and prints. Nobody may find a text of a person in any of it."""

    GIVEN = ("hunter2x", "sesame44", "rosebud77")
    ASK = ("Password:", "Your name:", "Department:")  # a person allows every key on these screens, and none on another one

    def run_it(self, react, show):
        top = pathlib.Path(self.top.name).resolve()
        (top / "given").mkdir(), (top / "given/A.DBF").write_bytes(b"x")
        self.programs, started, real = [], [], subprocess.Popen

        class Seen(real):
            """Every process that starts. The container is only looked at: nothing here needs Docker."""

            def __init__(self, words, *args, **more):
                started.append(list(map(str, words)))
                if words[0] == "docker":
                    raise OSError("no container in this test")
                super().__init__(words, *args, **more)

        class Each(InProcess):
            """Every copy is a program of its own, in a folder of its own."""

            def __init__(hands, folder, out, *private):
                out.mkdir(parents=True)
                InProcess.__init__(hands, folder, out, *private)
                with contextlib.suppress(OSError):
                    outside.Hands(folder, out / "real", *private)
                hands.p = Program([(1, 5, LONG), (3, 5, "Password:")], [[3, 15, 12]], (3, 15), react())
                self.programs.append(hands.p)

        one.Hands = Each
        a = types.SimpleNamespace(work=None, folder=top / "given", out=top / "out", run="A.EXE", letters=437, conf=[], quiet=0, id="a", form="f", language="en", layout=None,
                                  start=["ask", "Enter", "ask", "Enter"], menu=["ask", "Enter"], show=show, answer=[])
        said = io.StringIO()
        given = io.StringIO("".join(f"{text}\n" for text in self.GIVEN))
        with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said), unittest.mock.patch.object(sys, "stdin", given), unittest.mock.patch.object(subprocess, "Popen", Seen), \
             unittest.mock.patch.object(allow, "at_terminal", lambda one, whole, out: dict.fromkeys(allow.items(one), any(q in "\n".join(whole[0]) for q in self.ASK))):
            report = learn.once(a, top)
        self.assertEqual({pathlib.Path(words[0]).name for words in started}, {"docker", "learn", "git"}, "the processes were really seen")
        files = {str(p.relative_to(top)): p.read_bytes().decode("utf8") for p in top.rglob("*") if p.is_file()}
        names = {pathlib.Path(n).name for n in files}
        self.assertLessEqual({"report.json", "page.md", "learn.log", "trail.jsonl"}, names)
        for name, text in {**files, "the output": said.getvalue(), "the command lines": json.dumps(started)}.items():
            for secret in self.GIVEN:
                for part in (secret, secret[:5], secret[-5:]):
                    self.assertNotIn(part, text.lower(), name)
        return report, files

    @staticmethod
    def program(stops=None):
        """Three questions, one after the other. Each next screen says again what was typed. `stops`: it breaks off inside the third text."""
        def new():
            typed = [""]
            return lambda p, key: react(typed, p, key)

        def react(typed, p, key):
            if key == "Enter" and len(typed) < 4:
                typed.append("")
                n, said = len(typed) - 1, " and ".join(typed[:-1])
                lines = [(5, 5, f"Welcome {said.upper()}"), (7, 5, f"({typed[-2][3:]}) {typed[-2][:6]}")]
                return p.draw([(3, 5, Run.ASK[n]), *lines] if n < 3 else [(1, 5, "The form"), *lines, (20, 5, "Delete this")], [[3, 16, 12]] if n < 3 else (), (3, 16) if n < 3 else (20, 4))
            if len(key) == 1:
                typed[-1] += key
                if stops and len(typed) == 3 and len(typed[-1]) == stops:
                    return p.draw([(9, 5, f"No department {typed[-1]}"), (10, 5, "Not rosebud77 either"), (20, 5, "Delete all")], (), (20, 4))
            p.write(key)

        return new

    def test_three_texts_stand_in_no_file_and_in_no_line(self):
        report, files = self.run_it(self.program(), [])
        self.assertFalse(report["draft"])
        self.assertIn("The form", self.programs[0].text(), "the run really came that far")
        self.assertEqual(self.programs[0].letters()[: sum(map(len, self.GIVEN))], "".join(self.GIVEN))

    def test_a_stop_in_the_middle_of_a_text(self):
        report, files = self.run_it(self.program(stops=6), [])
        self.assertFalse(report["draft"])
        self.assertIn("No department", self.programs[0].text())
        self.assertTrue(self.programs[0].letters().endswith("rosebu"), "and nothing more went in")

    def test_an_old_value_without_a_source_is_private_too(self):
        """Every way that a text goes in says whether we invented it. Only that counts, and another copy knows it at once."""
        p = Program([(3, 5, "Customer:"), (20, 5, "Help")], [[3, 15, 10]], (3, 15))
        private = Out(one.Brain)
        c = self.copy(p, private=private)
        c.begin([3, 15, 10])
        c.type([3, 15, 10], "Marlowe", ours=False)
        c.note("stopped", why="waited for MARLOWE")
        private.write(pathlib.Path(self.top.name) / "report.json", dict(tries=[dict(stoppedAt=dict(line="Marlowe Delete"))]))
        other = self.copy(Program([(5, 5, "Marlowe was here")]), private=private)
        other.note("stopped", why="the line Marlowe was here")
        self.assertIn("Marlowe", p.text())
        for path in pathlib.Path(self.top.name).rglob("*"):
            if path.is_file():
                self.assertNotIn("marlo", path.read_text("utf8").lower(), path.name)


class NotTaken(Case):
    """The hands say when the program did not take a key. Such a key counts for nothing, and nobody sends it again."""

    def deaf(self, after=0):
        p = Program([(9, 5, "Name")], [BOX], BOX[:2])
        put = p.put
        p.put = lambda code, same: put(code, same) if len(p.got) < after else "left"
        c = self.copy(p)
        c.begin(BOX)
        return p, c

    def stuck(self, c, act):
        tries = [0]
        put = c.hands.p.put
        c.hands.p.put = lambda *a: (tries.__setitem__(0, tries[0] + 1), put(*a))[1]
        with self.assertRaisesRegex(one.Stuck, "did not take the key") as got:
            act()
        self.assertNotIsInstance(got.exception, (follow.Stop, one.Differs, one.Unproven))
        return tries[0]

    def test_a_key_that_was_not_taken_is_no_key(self):
        for act in (lambda c: c.press("Down"), lambda c: c.press("Enter", at=BOX)):
            p, c = self.deaf()
            self.assertEqual((self.stuck(c, lambda: act(c)), c.keys), (1, []))

    def test_a_letter_that_was_not_taken_is_no_letter(self):
        for after in (0, 2):
            p, c = self.deaf(after)
            self.assertEqual(self.stuck(c, lambda: c.type(BOX, "ABC")), after + 1)
            self.assertEqual((c.tried, len(p.got)), ("B" if after else None, after))

    def test_an_answer_that_was_not_taken_is_no_answer(self):
        p, c = self.deaf()
        c.opened = ()
        self.assertEqual((self.stuck(c, lambda: c.command("1")), c.keys), (1, []))

    def test_emptying_stops_too(self):
        p, c = self.deaf(2)
        c.type(BOX, "AB")
        self.assertEqual(self.stuck(c, lambda: c.clear(BOX)), 1)

    def record(self, p):
        """One record with the value ABC for the only box, as the learner types it."""
        InProcess.program = p
        box = dict(Letters.MAP["boxes"][0], key="name", at=BOX)
        real = follow.Typist.open_form
        follow.Typist.open_form = lambda c, check=False: (c.still(0), setattr(c, "opened", [c.f]), setattr(c, "form", c.f))
        try:
            return follow.type_record(setup(home=self.top.name, folder=self.top.name), dict(Letters.MAP, boxes=[box]), dict(name="ABC"), self.out())
        finally:
            follow.Typist.open_form = real

    def test_a_key_that_the_program_did_not_take_ends_the_record(self):
        p = Program([(9, 5, "Name")], [BOX], BOX[:2])
        p.put = lambda code, same: "left"
        self.assertIn("did not take the key", self.record(p)["stop"])



class Forms(Case):
    """Normal forms that the learner has to go through."""

    def form(self, boxes, lines=(), after=None):
        """A form of plain boxes one after the other: (row, col, size, what stands in it). `after`: what else a key does."""
        def react(p, key):
            if p.at == len(boxes):
                return
            r, c, n, *_ = boxes[p.at]
            row, col = p.cursor_at
            if key == "Enter":
                p.at += 1
                if after:
                    after(p, key)
                p.cursor_at = tuple(boxes[p.at][:2]) if p.at < len(boxes) else (24, 0)
            elif len(key) == 1 and col < c + n:
                p.write(key)
            elif key == "Backspace" and col > c:
                p.put_words(row, col - 1, " ")
                p.cursor_at = (row, col - 1)
            elif key in ("Right", "Left") and c <= col + (1 if key == "Right" else -1) < c + n:
                p.write(key)
            if key != "Enter" and after:
                after(p, key)

        p = Program(lines, [b[:3] for b in boxes], boxes[0][:2], react)
        for r, c, n, *words in boxes:
            p.put_words(r, c, words[0] if words else "")
        p.at = 0
        return p

    def walked(self, p, **more):
        c = self.copy(p, **more)
        return Walk().run(c)

    def in_two_steps(self, wrote):
        def after(p, key):
            if key == "Enter" and p.at == 1:
                p.changes.extend(["A.DBF"] * wrote)
                p.put_words(9, 0, "Date"), p.put_words(9, 16, "  /  /  "), p.light(9, 16, 8)

        p = self.form([(7, 16, 5), (9, 16, 8)], [(7, 0, "ID")], after)
        p.draw([(7, 0, "ID")], [(7, 16, 5)], (7, 16))
        return self.walked(p)

    def test_a_form_drawn_in_two_steps(self):
        trail, end = self.in_two_steps(False)
        self.assertEqual(len(trail), 2, end)

    def test_the_rest_of_a_form_is_known_to_every_copy(self):
        """The walk remembers the form as it opened and the rest of it that came later. A copy that follows a map has to remember the same,
        else the same box has another screen name there and a person is asked again for each box."""
        def after(p, key):
            if key == "Enter" and p.at == 1:
                for i in range(5):
                    p.put_words(15 + i, 2, "The rest of this form comes only now, line after line")
                p.light(9, 16, 8)

        p = self.form([(7, 16, 5), (9, 16, 8)], [(7, 0, "ID")], after)
        p.draw([(7, 0, "ID")], [(7, 16, 5)], (7, 16))
        boxes = [dict(key=k, at=at, column=k, screen="main", maxBytes=at[2], letters="as_typed", required=False, readBack="trimmed") for k, at in (("id", [7, 16, 5]), ("day", [9, 16, 8]))]
        c = self.copy(p, kind=lambda s, out: follow.Typist(s, out, dict(boxes=boxes, maskedCells=[], endKeys=[], leaveKeys=[], afterSaveAnswers=[])))
        c.form = c.f
        c.fill(dict(id="AB", day="CD"))
        self.assertEqual(len(c.opened), 2)
        self.assertIn("The rest of this form", "".join(c.brain("look", frame=c.opened[1], table=c.s.table)["lines"]))

    def test_a_new_box_after_a_changed_file_is_left_alone(self):
        """It can be the next box of the form, or the first place of what comes after a save. Nobody can tell, so nothing goes in there."""
        self.assertEqual(len(self.in_two_steps(True)[0]), 1)

    def test_a_status_line_that_changes_with_each_box(self):
        says = ["Enter the item code from your supplier catalog", "Select a different quantity"]
        boxes = [(3 + i, 16, 12) for i in range(13)]
        p = self.form(boxes, [(3 + i, 1, f"F{3 + i}") for i in range(13)] + [(23, 0, says[0])], lambda p, key: key == "Enter" and p.put_words(23, 0, says[p.at % 2].ljust(50)))
        trail, end = self.walked(p)
        self.assertEqual(len(trail), 13, end)

    def test_wide_boxes_one_under_the_other(self):
        p = self.form([(3 + i, 16, 30) for i in range(13)], [(3 + i, 1, f"Line {chr(65 + i)}") for i in range(13)])
        trail, end = self.walked(p)
        self.assertEqual(len(trail), 13, end)

    def test_an_amount_with_a_live_total(self):
        def after(p, key):
            shown = p.cells[9 * 80 + 16 : 9 * 80 + 23].decode().strip()
            p.put_words(22, 6, (shown if "." in shown else shown + ".00").ljust(7))

        p = self.form([(9, 16, 7, "   0.00")], [(9, 5, "Price"), (22, 0, "Total 0.00")], after)
        c = self.copy(p)
        c.begin([9, 16, 7])
        self.assertEqual((c.type([9, 16, 7], "12.50")["typed"], p.letters()), (5, "12.50"))

    def shifted(self, fill="   .  "):
        """A box in which the digits move to the left past a point that the program prints. It takes no point, and Backspace in the empty box
        goes to the line above, which is another record."""
        have = [""]

        def react(p, key):
            if key.isdigit():
                have[0] += key
            elif key == "Backspace" and have[0]:
                have[0] = have[0][:-1]
            elif key == "Backspace":
                p.cursor_at = (8, 21)
            d = have[0].rjust(5)
            p.put_words(9, 16, d[:3] + "." + d[3:] if have[0] else fill)

        return Program([(8, 5, "Price"), (8, 16, " 12.00"), (9, 5, "Price"), (9, 16, fill)], [(8, 16, 6), (9, 16, 6)], (9, 21), react)

    def test_a_point_that_the_box_prints_itself_is_no_lost_letter(self):
        c = self.copy(self.shifted())
        c.begin([9, 16, 6])
        got = c.type([9, 16, 6], "95.12")
        self.assertEqual((got["silent"], c.raw([9, 16, 6])), ([], b" 95.12"))

    def test_a_cursor_in_the_last_place_walks_the_other_way(self):
        """Right does nothing in the last place of a box. In the line of a menu Left does nothing either."""
        def react(walks):
            def act(p, key):
                row, col = p.cursor_at
                if walks and key in ("Right", "Left"):
                    p.cursor_at = (row, max(16, min(19, col + (1 if key == "Right" else -1))))
            return act

        for walks in (True, False):
            p = Program([(9, 5, "Year"), (9, 16, "1913")], [(9, 16, 4)], (9, 19), react(walks))
            c = self.copy(p)
            c.begin((9, 16, 4))
            if walks:
                c.press("Enter", at=[9, 16, 4])
                self.assertEqual(p.keys()[-1], "Enter")
            else:
                self.stops(lambda: c.press("Enter", at=[9, 16, 4]))
                self.assertNotIn("Enter", p.keys())

    def test_emptying_ends_when_the_box_is_empty(self):
        for fill in ("   .  ", "  0.00"):
            p = self.shifted(fill)
            c = self.copy(p)
            c.begin([9, 16, 6])
            c.type([9, 16, 6], "9512")
            c.clear([9, 16, 6])
            self.assertEqual((c.look()["here"], p.keys().count("Backspace"), c.raw([9, 16, 6]).decode()), ([9, 16, 6], 4, fill))

    def test_a_letter_that_a_box_ignores_still_stops_the_text(self):
        p = self.shifted()
        c = self.copy(p)
        c.begin([9, 16, 6])
        got = c.type([9, 16, 6], "9x5")
        self.assertEqual((got["typed"], got["silent"], p.letters()), (1, [1], "9xx"))

    def test_a_box_that_moves_on_by_itself(self):
        flag, code = dict(Letters.MAP["boxes"][0], key="flag", at=[9, 16, 1]), dict(Letters.MAP["boxes"][0], key="code", at=[9, 17, 4])
        p = Program([(9, 5, "Flag")], [[9, 16, 1]], (9, 16))
        p.light(9, 17, 4, 0x1F)
        c = self.copy(p, kind=follow.Typist, more=(dict(Letters.MAP, boxes=[flag, code]),))
        c.fill_box(flag, "N", False)
        self.assertEqual(p.keys(), ["N"])

    def test_a_yes_or_no_box_of_the_form(self):
        p = self.form([(7, 16, 9), (9, 16, 1), (11, 16, 9)], [(7, 0, "Name"), (9, 0, "Active (Y/N)"), (11, 0, "Town")])
        trail, end = self.walked(p)
        self.assertEqual([t["kind"] for t in trail][:3], ["box"] * 3, end)

    def test_a_question_at_the_end_is_no_box(self):
        for words in ("Is it right? (Y/N)", "Delete it (Y/N)", "Save (Y/N)"):
            p = self.form([(7, 16, 9), (9, 20, 1)], [(7, 0, "Name"), (9, 0, words)])
            c = self.copy(p)
            c.begin([7, 16, 9])
            p.at, p.cursor_at = 1, (9, 20)
            c.still(0)
            c.begin([9, 20, 1])
            self.stops(lambda: c.type([9, 20, 1], "Y"))
            self.assertEqual(p.letters(), "", words)


if __name__ == "__main__":
    unittest.main()
