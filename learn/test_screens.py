"""Whole little programs, drawn here, played against the real gate in Rust and the real hands. No emulator is needed.

    cargo build -p finder && python3 -B learn/test_screens.py

`cargo test -p finder` runs it too, with the gate that it just built. Each program notes every key with the screen that it had when the
key came. So a test can say: this letter never came while that menu stood there.
"""
import contextlib, io, json, os, pathlib, struct, sys, tempfile, time, types, unittest

sys.path[:0] = [str(pathlib.Path(__file__).resolve().parent), str(pathlib.Path(__file__).resolve().parents[1] / "spikes/2a")]
import follow, hands, learn, one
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

    def __call__(self, do, **more):
        return json.loads(json.dumps(getattr(self, do)(**json.loads(json.dumps(more)))))

    def keep(self, name):
        return dict(changes=self.changes, keys=len(self.p.got))

    def close(self):
        pass


class Nobody(Allowed):
    """Nobody sits there. It counts who would have been asked."""

    def __init__(self):
        self.all, self.asked, self.now = {}, [], set()

    def ask(self, want, key, whole=None):
        self.asked.append((want["screen"], key, want["word"]))
        return False


def setup(**more):
    return types.SimpleNamespace(**{**dict(folder="", home="", lines=[], number=437, table="cp437", conf={}, idle=[], start=[], menu=[], quiet=0, seed=1, told=[], allowed=Nobody(), seen=[], gaps=[], secret=set(), texts={}, private=Out(one.Brain),
                                           byte=lambda ch: ch.encode("cp437")[0]), **more})


class Case(unittest.TestCase):
    def setUp(self):
        self.real, one.Hands = one.Hands, InProcess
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

    MAP = dict(boxes=[dict(key="last-name", at=[9, 16, 4], column="LAST", required=True, maxBytes=4, letters="as_typed", readBack="trimmed", screen="main")], maskedCells=[], startKeys=[], pathKeys=[],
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
        form, values = [(5, 20, "Customers"), (9, 5, "Name"), (9, 16, "Anna")], {"last-name": "Anna"}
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
        second = [(5, 20, "Customers"), (8, 10, "\u250c" + "\u2500" * 12 + " Car groups " + "\u2500" * 12 + "\u2510"), (12, 12, "Number:")]
        self.assertEqual(after(second, [[12, 20, 6]], (12, 20)), "Car groups")
        self.assertIsNone(after(second, [[12, 20, 6]], (12, 20), expectTitle=None), "before the title is known nothing is said")

    def test_a_clock_is_no_box_to_pass_with_enter(self):
        """The cells that move stand in the map beside the boxes that are left alone."""
        p = Program([(9, 5, "Name"), (12, 5, "View"), (13, 5, "Edit")], [[12, 5, 4]], (12, 5), lambda p, key: None)
        c = self.copy(p, kind=follow.Typist, more=(dict(self.MAP, maskedCells=[[12, 5, 4]]),))
        self.stops(lambda: c.fill({"last-name": "Anna"}))
        self.assertNotIn("Enter", p.keys())

    MENU = [(4, 5, "A. Add"), (5, 5, "D. Delete all"), (9, 5, "Choice:")]

    def test_a_value_of_the_record_never_goes_into_a_menu(self):
        for box in ([9, 16, 1], [9, 16, 4]):
            p = Program(self.MENU, [box], (9, 16), lambda p, key: None)
            InProcess.program = p
            m = dict(self.MAP, openRow=dict(by="key", keys=[dict(press=dict(text="{last-name}"))]))
            got = follow.open_again(setup(home=self.top.name, folder=self.top.name), m, {"last-name": "D"}, self.out(), None)
            self.assertEqual((p.letters(), got["run"]), ("", None), box)

    def test_the_longest_moment_counts_while_a_record_is_opened_again_too(self):
        p = Program([(9, 5, "Boats")], (), (20, 0), lambda p, key: None)
        p.gap, InProcess.program = 0.25, p
        s = setup(home=self.top.name, folder=self.top.name)
        follow.open_again(s, dict(self.MAP, openRow=dict(by="last", keys=[dict(press=dict(key="End"))])), {"last-name": "D"}, self.out(), None)
        self.assertEqual((p.keys(), max(s.gaps)), (["End"], 0.25))

    def test_the_key_of_the_record_never_goes_into_a_menu(self):
        p = Program(self.MENU, [[9, 16, 4]], (9, 16), lambda p, key: None)
        InProcess.program = p
        blank = Program([(9, 5, "Name")], [[9, 16, 4]], (9, 16)).frame()
        form = dict(rows=25, cursor=[9, 16], cells=blank["cells"].hex(), colours=blank["colours"].hex(), changes=0)
        follow.open_again(setup(home=self.top.name, folder=self.top.name), self.MAP, {"last-name": "D"}, self.out(), form)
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
    def test_every_key_of_our_hands_is_stopped_by_a_dangerous_word_anywhere(self):
        self.assertGreater(len(hands.KEYS), 25)
        program = Program([(3, 5, "Name:")])
        c = self.copy(program)
        real, one.time = one.time, types.SimpleNamespace(time=time.time, sleep=lambda _: None)  # nothing moves here, and there are a hundred keys to ask for
        self.addCleanup(setattr, one, "time", real)

        def gate(key, line):
            program.draw([(3, 5, "Name:"), (23, 4, line)])
            c.still(0)
            return c._gate({"key": key}, key)

        for key in hands.KEYS:
            for line in ("F1=Help  Delete <Enter>", "2.  Delete all", "D e l e t e", "[DELETE]"):
                if key in ("Esc", "Up", "Down", "Left", "Right", "Tab"):
                    self.assertIsNone(gate(key, line), (key, line))
                else:
                    with self.assertRaises(one.Danger, msg=(key, line)):
                        gate(key, line)
            self.assertIsNone(gate(key, "F1=Help  Search <Enter>"), key)

    def test_a_person_allows_one_key_on_one_screen(self):
        p = Program([(3, 5, "Name:"), (23, 4, "F2 Delete")])
        top = tempfile.TemporaryDirectory()
        self.addCleanup(top.cleanup)
        given = Allowed(top.name)
        c = self.copy(p, allowed=given)
        for key in ("Enter", "F2"):
            with self.assertRaises(one.Danger):
                c.press(key)
        [(screen, asked)] = given.all.items()
        self.assertEqual((asked["keys"], asked["lines"][23].strip()), (dict(Enter=None, F2=None), "F2 Delete"))
        given.say(screen, "Enter", True), given.say(screen, "F2", False)
        c = self.copy(p, allowed=Allowed(top.name))
        c.press("Enter")
        with self.assertRaises(one.Danger):
            c.press("F2")
        p.put_words(23, 4, "F2 Delete all")
        c.still(0)
        with self.assertRaises(one.Danger, msg="one letter more is another screen"):
            c.press("Enter")
        self.assertEqual((p.keys(), Allowed(top.name).count()), (["Enter"], dict(screens=2, looks=2, keys=2, yes=1, no=1, open=1)))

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
        return p, Allowed(self.top.name, begins=True)

    def test_a_yes_holds_while_a_clock_ticks(self):
        """The clock goes on while the person thinks and after that, and it is still one question."""
        p, given = self.ticking()
        for _ in range(2):
            with self.assertRaises(one.Danger):
                self.copy(p, allowed=given).press("F3")
        [(screen, asked)] = given.all.items()
        given.say(screen, "F3", True)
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
        given.say(screen, "Enter", True)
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
        given = Allowed(self.top.name, begins=True)
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.add()
        self.assertEqual([list(one["keys"]) for one in given.all.values()], [["Insert"]])

    def test_a_cursor_that_a_key_moved_still_counts(self):
        p = Program([(9, 5, "3. Files"), (10, 5, "5. Void")], (), (9, 4), lambda p, key: setattr(p, "cursor_at", (p.cursor_at[0] + 1, 4)))
        given = Allowed(self.top.name, begins=True)
        c = self.copy(p, allowed=given)
        with self.assertRaises(one.Danger):
            c.press("Enter")
        [(screen, _)] = given.all.items()
        given.say(screen, "Enter", True)
        c.press("Down")
        with self.assertRaises(one.Danger):
            c.press("Enter")
        self.assertEqual(p.keys(), ["Down"])

    def written(self, c=None):
        """Every file that the learner wrote, without one exception."""
        return {str(p): p.read_text("utf8") for p in pathlib.Path(self.top.name).rglob("*") if p.is_file()}

    def hides(self, given, start, secret, react, lines, parts):
        """Types the text on the way, and then asks for a key on the screen that came. No part of the text may stand in any file."""
        p = Program(lines, (), (3, 15), react)
        c = self.copy(p, opened=False, allowed=given, start=start, texts={"start-1": secret})
        with self.assertRaises(one.Danger):
            c.go(start)
            c.press("F2")
        c.note("stopped", why=f"waited for {secret}")
        all = self.written()
        self.assertIn(pathlib.Path(self.top.name) / "allowed.json", map(pathlib.Path, all))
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
            given = Allowed(self.top.name, begins=True)
            _, asked = self.hides(given, ["={start-1}", "Enter"], "hunter2x", react, [(3, 5, "Password:")], parts)
            self.assertEqual(asked[-1]["keys"], dict(F2=None))
            self.assertEqual((asked[-1]["lines"][3][:14], asked[-1]["lines"][20].strip(), asked[-1]["word"]), ("     Password:", "Delete", "delete"))
            self.assertEqual(asked[-1]["cursor"], [9, 13] if react is shows else [3, 15], "the cursor does not tell how long it is")
            pathlib.Path(self.top.name, "allowed.json").unlink()

    def test_the_name_of_a_screen_says_nothing_about_the_text(self):
        """The same text on the same screen has another name in another run. So nobody can try texts until a name fits."""
        names = []
        for secret in ("hunter2x", "hunter2x"):
            given = Allowed(self.top.name, begins=True)
            self.hides(given, ["={start-1}", "Enter"], secret, lambda p, key: p.draw([(3, 5, "Password:"), (9, 5, secret), (20, 5, "Delete")], (), (9, 13)) if key == "Enter" else p.write(key), [(3, 5, "Password:")], (secret,))
            names += list(given.all)
            pathlib.Path(self.top.name, "allowed.json").unlink()
        self.assertEqual(len(set(names)), 2)

    def test_a_yes_never_counts_for_a_screen_that_differs_in_an_old_private_place(self):
        """The person saw item 1 and said yes. Then item 2 stands there, in the very place where the person typed before."""
        def react(p, key):
            if key == "Enter":
                p.draw([(3, 5, "Password:"), (3, 15, "item 1"), (20, 5, "F2 Delete")], (), (20, 5))
            elif key == "Esc":
                p.put_words(3, 15, "item 2")
            else:
                p.write(key)

        p, start = Program([(3, 5, "Password:")], (), (3, 15), react), ["={start-1}", "Enter"]
        given = Allowed(self.top.name, begins=True)
        c = self.copy(p, opened=False, allowed=given, start=start, texts={"start-1": "hunter2x"})
        c.go(start)
        with self.assertRaises(one.Danger):
            c.press("F2")
        [(screen, _)] = given.all.items()
        given.say(screen, "F2", True)
        c.press("Esc")
        with self.assertRaises(one.Danger):
            c.press("F2")
        self.assertNotIn("F2", p.keys())
        self.assertEqual(len(given.all), 2, "the other screen is its own question")
        # A new run of the learner: a yes for a screen with a private place counts no more, also when the file still has it.
        p = Program([(3, 5, "Password:")], (), (3, 15), react)
        c = self.copy(p, opened=False, allowed=Allowed(self.top.name), start=start, texts={"start-1": "hunter2x"})
        c.go(start)
        with self.assertRaises(one.Danger):
            c.press("F2")
        self.assertEqual(Allowed(self.top.name, begins=True).all, {})

    def test_a_letter_of_a_person_has_only_its_name(self):
        """One letter as a command. The yes is for the name, it lets the letter in, and it holds for this run only."""
        lines = [(3, 5, "Your secret choice:"), (20, 5, "Delete")]
        start, texts = ["={start-1}"], {"start-1": "Q"}
        echo = lambda p, key: (p.put_words(3, 25, key), setattr(p, "cursor_at", (3, 26)))
        p, given = Program(lines, (), (3, 25), echo), Allowed(self.top.name, begins=True)
        for _ in range(2):
            with self.assertRaises(one.Danger):
                self.copy(p, opened=False, allowed=given, texts=texts).go(start)
        [(screen, asked)] = given.all.items()
        self.assertEqual(asked["keys"], {"={start-1}": None})
        given.say(screen, "={start-1}", True)
        c = self.copy(p, opened=False, allowed=given, texts=texts)
        c.go(start)
        self.assertEqual(p.letters(), "Q")
        with self.assertRaises(one.Danger):
            c.press("F2")
        for name, text in self.written().items():
            self.assertNotRegex(text, r"(?<![A-Za-z])Q(?![A-Za-z])", name)
        self.assertNotIn(True, [v for o in Allowed(self.top.name, begins=True).all.values() for v in o["keys"].values()], "the next run can have another letter")

    FORM = [(2, 5, "Customers"), (6, 5, "Name"), (8, 5, "Town"), (10, 5, "Street"), (24, 2, "F7-select  DEL-delete")]
    BOXES = [[6, 16, 8], [8, 16, 8], [10, 16, 8]]

    def boxes(self, enter=lambda p, n: None):
        """A form with a dangerous foot line. Enter goes to the next box, and `enter` can do more. The person says yes to what a form
        needs, and to nothing else."""
        def react(p, key):
            row, col = p.cursor_at
            n = (row - 6) // 2
            if key == "Enter":
                p.cursor_at = (row + 2, 16)
                enter(p, n)
            elif key == "Backspace" and col > 16:
                p.put_words(row, col - 1, " ")
                p.cursor_at = (row, col - 1)
            elif len(key) == 1 or key in ("Left", "Right"):
                p.write(key)

        class Person(Allowed):
            asked_for = []

            def ask(self, want, key, whole=None):
                one = self.all.get(want["screen"], {})
                self.asked_for = [*self.asked_for, (key, want["kind"] and ("box" if want["alone"] else "form"), bool(one.get("change", {}).get(key)))]
                self.all = self.change(lambda all: all.setdefault(want["screen"], dict({k: want[k] for k in ("word", "once", "cursor", "lines")}, over=want["kind"] and ("box" if want["alone"] else "form"), keys={}))["keys"].setdefault(key, None))
                if want["kind"]:
                    self.say(want["screen"], key, True)
                return bool(want["kind"])

        return Program(self.FORM, self.BOXES, (6, 16), react), Person(self.top.name, begins=True)

    def through(self, p, given):
        c = self.copy(p, allowed=given)
        for at in self.BOXES:
            c.begin(at)
            c.type(at, "Anna")
            c.clear(at)
            c.type(at, "Bo")
            if at != self.BOXES[-1]:
                c.press("Enter", at=at)
        c.settle()
        return c

    def test_a_form_asks_once_for_texts_and_once_for_enter(self):
        """Red before: each box asked for its text, for each Backspace and for its Enter."""
        p, given = self.boxes()
        self.through(p, given)
        self.assertEqual(given.asked_for, [("text", "form", False), ("Enter", "form", False)])
        self.assertEqual((p.keys().count("Backspace"), p.keys().count("Enter"), given.count()["looks"]), (12, 2, 2))
        self.assertNotIn("Delete", p.keys())

    def test_a_value_of_the_shop_in_one_box_asks_nothing_more_in_the_next(self):
        """Red before: the next box was asked about as if the old value of the box before it went in there too."""
        p, given = self.boxes()
        c = self.copy(p, allowed=given)
        first, second = self.BOXES[:2]
        c.begin(first)
        c.type(first, "Anna")
        ask = given.ask

        def yes(want, key, whole=None):
            """A person allows the old value, on exactly this screen."""
            ask(want, key, whole)
            given.say(want["screen"], key, True)
            return True

        given.ask = yes
        c.clear(first)
        c.type(first, "Otto", ours=False)
        c.press("Enter", at=first)
        given.ask, given.asked_for = ask, []
        c.begin(second)
        c.prove(second)
        c.settle()
        self.assertEqual(given.asked_for, [])

    def test_a_yes_ends_when_enter_does_more(self):
        p, given = self.boxes(lambda p, n: n == 0 and p.put_words(8, 30, "Rome"))
        self.through(p, given)
        # The words beside the box are new, so the form has another name now, and nothing that was said before counts there.
        self.assertEqual(given.asked_for, [("text", "form", False), ("Enter", "form", False), ("text", "form", False), ("Enter", "form", False)])
        [one] = [one for one in given.all.values() if one.get("change")]
        self.assertIn("Rome", " ".join(one["change"]["Enter"]))
        self.assertEqual((one["except"], "Enter" in one["keys"]), ({"Enter": [self.BOXES[0]]}, False))
        # The next copy meets the first form again: this box has its own question now, and the others a new one that says why.
        given.asked_for = []
        q, _ = self.boxes(lambda p, n: n == 0 and p.put_words(8, 30, "Rome"))
        self.through(q, given)
        self.assertEqual(given.asked_for, [("Enter", "form", True), ("Enter", "box", False)])

    @contextlib.contextmanager
    def terminal(self, answer):
        """A person at the terminal: what each look named, and what he said."""
        import allow
        looks, real = [], (allow.at_terminal, allow.sys)
        allow.sys = types.SimpleNamespace(stdin=types.SimpleNamespace(isatty=lambda: True), stdout=types.SimpleNamespace(isatty=lambda: True))
        allow.at_terminal = lambda one, keys, whole=None, out=None: looks.append(keys) or allow.chosen(keys, answer(keys))
        try:
            yield looks
        finally:
            allow.at_terminal, allow.sys = real

    def test_one_look_settles_all_keys_of_a_form(self):
        """Red before: text, Enter, Home and End were four questions about the same screen."""
        p, _ = self.boxes()
        given = Allowed(self.top.name, begins=True)
        with self.terminal(lambda keys: "yes") as looks:
            self.through(p, given)
        self.assertEqual(looks, [["text", "Enter", "Home", "End"]])
        self.assertEqual(given.count(), dict(screens=1, looks=1, keys=4, yes=4, no=0, open=0))

    def test_a_person_takes_one_key_out(self):
        p, _ = self.boxes()
        given = Allowed(self.top.name, begins=True)
        with self.terminal(lambda keys: "2") as looks, self.assertRaises(one.Danger):
            self.through(p, given)
        self.assertEqual((len(looks), p.keys().count("Enter"), p.keys().count("Backspace")), (1, 0, 4))

    def test_what_a_key_did_in_one_box_is_settled_in_one_look(self):
        more = lambda p, n: n == 0 and p.put_words(8, 30, "Rome")
        p, _ = self.boxes(more)
        given = Allowed(self.top.name, begins=True)
        with self.terminal(lambda keys: "yes") as looks:
            self.through(p, given)
            looks.clear()
            q, _ = self.boxes(more)
            self.through(q, given)
            self.assertEqual(looks, [["Enter", "Enter in the box 6:16:8"]])
            looks.clear()
            r, _ = self.boxes(more)
            self.through(r, given)
            self.assertEqual(looks, [])

    def test_the_yes_for_one_box_can_stay_out(self):
        """The key goes on in the other boxes, and never in the one where it did more."""
        more = lambda p, n: n == 0 and p.put_words(8, 30, "Rome")
        p, _ = self.boxes(more)
        given = Allowed(self.top.name, begins=True)
        with self.terminal(lambda keys: "2" if len(keys) == 2 else "yes"):
            self.through(p, given)
            q, _ = self.boxes(more)
            with self.assertRaises(one.Danger):
                self.through(q, given)
        self.assertNotIn("Enter", q.keys())

    def test_what_the_last_key_did_is_never_lost(self):
        """Red before: nobody looked any more at what the last key of a copy did, so the yes stayed in the list. An error and a stopped
        program are two more ways out."""
        more = lambda p, n: p.put_words(8, 30, "Rome")
        for how in ("end", "error", "gone", "no answer"):
            folder = tempfile.TemporaryDirectory()
            self.addCleanup(folder.cleanup)
            given = Allowed(folder.name, begins=True)
            p, _ = self.boxes(more)
            with self.terminal(lambda keys: "yes"), contextlib.suppress(KeyError):
                c = self.copy(p, allowed=given)
                with c:
                    c.begin(self.BOXES[0])
                    c.type(self.BOXES[0], "Anna")
                    if how == "gone":
                        real = c.still
                        c.still = lambda *a, **k: self.gone()
                        with contextlib.suppress(one.Gone):
                            c.press("Enter", at=self.BOXES[0])
                    elif how == "no answer":  # the key can have gone in, and then the container broke
                        hands = c.hands
                        c.hands = lambda do, **more: self.gone() if do in ("key", "still") else hands(do, **more)
                        c.hands.close = hands.close
                        with contextlib.suppress(one.Gone):
                            c.press("Enter", at=self.BOXES[0])
                    else:
                        c.press("Enter", at=self.BOXES[0])
                    if how == "error":
                        raise KeyError("something else")
            [kept] = [x for x in given.all.values() if x["over"] == "form"]
            self.assertEqual((kept["except"], "Enter" in kept["keys"], kept["keys"]["text"]), ({"Enter": [self.BOXES[0]]}, False, True), how)

    def gone(self):
        raise one.Gone("the container ended")

    def test_a_private_letter_that_enter_wrote_over_stays_private(self):
        """Red before: only the private places of the newer screen were hidden, and the older screen still showed the letter."""
        p, _ = self.boxes(lambda p, n: p.put_words(14, 5, "Name of  the town   "))
        given = Allowed(self.top.name, begins=True)
        p.put_words(14, 5, "Your sign: Q        ")
        with self.terminal(lambda keys: "yes"):
            c = self.copy(p, allowed=given)
            c.hidden = {(14, 16): (1, c.front([14, 16, 1], c.f), b"Q")}
            self.assertEqual(c.places(), [[14, 16, 1]])
            c.begin(self.BOXES[0])
            c.type(self.BOXES[0], "Anna")
            c.press("Enter", at=self.BOXES[0])
            c.settle()
        [kept] = [x for x in given.all.values() if x.get("change")]
        self.assertIn("Your sign:", " ".join(kept["change"]["Enter"]))
        self.assertNotIn("Q", (pathlib.Path(self.top.name) / "allowed.json").read_text())

    def test_only_a_plain_answer_is_a_yes(self):
        import allow
        keys = ["text", "Enter", "End"]
        got = lambda answer: [k for k, yes in allow.chosen(keys, answer).items() if yes]
        self.assertEqual([got("yes"), got("2"), got("1, 3"), got("02")], [keys, ["text", "End"], ["Enter"], ["text", "End"]])
        for other in ("", "no", "yes 2", "4", "0", "-1", "yes please", "\u00b2"):
            self.assertEqual(got(other), [], other)

    def test_delete_is_not_asked_about_while_a_box_is_emptied(self):
        """Backspace does nothing in this box. The screen says `delete`, so the key Delete stays out and nobody has to decide it."""
        p, _ = self.boxes()
        react = p.react
        p.react = lambda q, key: None if key == "Backspace" else react(q, key)
        given = Allowed(self.top.name, begins=True)
        c = self.copy(p, allowed=given)
        with self.terminal(lambda keys: "yes") as looks:
            c.begin(self.BOXES[0])
            c.type(self.BOXES[0], "Anna")
            with contextlib.suppress(one.Stuck, one.Danger, one.Unproven):
                c.clear(self.BOXES[0])
        self.assertEqual(len(looks), 1)
        self.assertIn("Backspace", p.keys())
        self.assertNotIn("Delete", p.keys())

    def test_the_question_says_what_the_yes_covers(self):
        import allow
        one = dict(word="del", labels=["DEL-delete"], over="form", change=dict(Enter=["line 8: a became b"]))
        said = "\n".join(allow.about(one, ["Enter"]))
        for words in ("This screen also says: DEL-delete", "press Enter", "every box of this form", "line 8: a became b"):
            self.assertIn(words, said)
        self.assertIn("Backspace", allow.about(one, ["text"])[-1])
        self.assertIn("exactly this screen", allow.about(dict(word="del"), ["F3"])[-1])

    def test_the_terminal_shows_all_and_the_file_does_not(self):
        import allow
        seen, real = [], (allow.at_terminal, allow.sys)
        allow.sys = types.SimpleNamespace(stdin=types.SimpleNamespace(isatty=lambda: True), stdout=types.SimpleNamespace(isatty=lambda: True))
        allow.at_terminal = lambda one, keys, whole=None, out=None: seen.append(whole[0][9].strip()) or dict.fromkeys(keys, False)
        try:
            self.hides(Allowed(self.top.name, begins=True), ["={start-1}", "Enter"], "hunter2x", lambda p, key: p.draw([(9, 5, "hunter2x"), (20, 5, "Delete")], (), (9, 13)) if key == "Enter" else p.write(key), [(3, 5, "Password:")], ("hunte",))
        finally:
            allow.at_terminal, allow.sys = real
        self.assertEqual(seen, ["hunter2x"])

    def test_a_list_of_an_earlier_learner_is_named_and_stays(self):
        old = pathlib.Path(self.top.name) / "allow.json"
        old.write_text('{"s": {"lines": ["hunter2x"]}}')
        given = Allowed(self.top.name, begins=True)
        self.assertEqual((given.old(), given.all, old.read_text()), ([str(old)], {}, '{"s": {"lines": ["hunter2x"]}}'))

    def test_an_old_value_of_the_shop_is_hidden_like_a_text_of_a_person(self):
        p = Program([(3, 5, "Customer:"), (20, 5, "F2 Post")], [[3, 15, 10]], (3, 15))
        given = Allowed(self.top.name, begins=True)
        c = self.copy(p, allowed=given, secret={"name"})
        c.begin([3, 15, 10])
        with self.assertRaises((one.Danger, one.Stuck)):
            c.type([3, 15, 10], "Marlowe", ours=False, source="name")
        [(screen, asked)] = given.all.items()
        given.say(screen, "text", True)
        p.cursor_at = (3, 15)
        c = self.copy(p, allowed=given, secret={"name"})
        c.begin([3, 15, 10])
        c.type([3, 15, 10], "Marlowe", ours=False, source="name")
        with self.assertRaises(one.Danger):
            c.press("F2")
        self.assertIn("Marlowe", p.text())
        for name, text in self.written().items():
            self.assertNotIn("marlo", text.lower(), name)

    def test_nobody_there_is_a_no_and_waits_once(self):
        with tempfile.TemporaryDirectory() as top:
            given, t = Allowed(top, 0.6), time.time()
            for key in ("F1", "F2", "F3"):
                self.assertFalse(given.ask(dict(screen="s", word="delete", once=False, lines=[""], cursor=[0, 0]), key))
            self.assertLess(time.time() - t, 2)


class Run(Case):
    """A whole run of the learner, with everything that it writes and prints. Nobody may find a text of a person in any of it."""

    GIVEN = ("hunter2x", "sesame44", "rosebud77")

    def run_it(self, react, show):
        import allow
        top = pathlib.Path(self.top.name).resolve()
        (top / "given").mkdir(), (top / "given/A.DBF").write_bytes(b"x")
        self.programs = []

        class Each(InProcess):
            """Every copy is a program of its own, in a folder of its own."""

            def __init__(hands, folder, out, *private):
                out.mkdir(parents=True)
                InProcess.__init__(hands, folder, out, *private)
                hands.p = Program([(1, 5, "A program of a shop that does not exist. It is here for this one test only."), (3, 5, "Password:")], (), (3, 15), react())
                self.programs.append(hands.p)

        one.Hands = Each
        a = types.SimpleNamespace(work=None, folder=top / "given", out=top / "out", run="A.EXE", letters=437, conf=[], quiet=0, id="a", form="f", name=None, language="en", fixes=None, layout=None, wait=0, unseen=0,
                                  start=["=hunter2x", "Enter", "=sesame44", "Enter"], menu=["=rosebud77", "Enter"], show=show, answer=[])
        said, real = io.StringIO(), one.SCREENS
        one.SCREENS = True
        try:
            with contextlib.redirect_stdout(said), contextlib.redirect_stderr(said):
                report = learn.once(a, top)
        finally:
            one.SCREENS = real
        files = {str(p.relative_to(top)): p.read_bytes().decode("utf8") for p in top.rglob("*") if p.is_file()}
        names = {pathlib.Path(n).name for n in files}
        self.assertLessEqual({"report.json", "page.md", "learn.log", "trail.jsonl", "screens.txt"}, names)
        for name, text in {**files, "the output": said.getvalue()}.items():
            for secret in self.GIVEN:
                for part in (secret, secret[:5], secret[-5:]):
                    self.assertNotIn(part, text.lower(), name)
        return report, files

    @staticmethod
    def program(stops=None):
        """Three questions, one after the other. Each next screen says again what was typed. `stops`: it breaks off inside the third text."""
        ask = ["Password:", "Your name:", "Department:"]

        def new():
            typed = [""]
            return lambda p, key: react(typed, p, key)

        def react(typed, p, key):
            if key == "Enter" and len(typed) < 4:
                typed.append("")
                n, said = len(typed) - 1, " and ".join(typed[:-1])
                lines = [(5, 5, f"Welcome {said.upper()}"), (7, 5, f"({typed[-2][3:]}) {typed[-2][:6]}")]
                return p.draw([(3, 5, ask[n]), *lines] if n < 3 else [(1, 5, "The form"), *lines, (20, 5, "Delete this")], (), (3, 16) if n < 3 else (20, 4))
            if len(key) == 1:
                typed[-1] += key
                if stops and len(typed) == 3 and len(typed[-1]) == stops:
                    return p.draw([(9, 5, f"No department {typed[-1]}"), (10, 5, "Not rosebud77 either"), (20, 5, "Delete all")], (), (20, 4))
            p.write(key)

        return new

    def test_three_texts_stand_in_no_file_and_in_no_line(self):
        report, files = self.run_it(self.program(), [])
        self.assertFalse(report["published"])
        self.assertIn("The form", "".join(files.values()), "the run really came that far")
        self.assertEqual(self.programs[0].letters()[: sum(map(len, self.GIVEN))], "".join(self.GIVEN))

    def test_a_stop_in_the_middle_of_a_text(self):
        report, files = self.run_it(self.program(stops=6), [])
        self.assertFalse(report["published"])
        self.assertIn("No department", "".join(files.values()), "the screen of the stop stands in the files")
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

    def fate(self, made, wrote=b""):
        """What the one proof says, with real files: one old row, and what the program wrote."""
        m = json.loads((one.REPO / "docs/results/learned/sccv/map.json").read_text("utf8"))
        box = dict(Letters.MAP["boxes"][0], key="name", at=BOX, column="LAST", maxBytes=8)
        m.update(boxes=[box], keyColumn="LAST", file="A.DBF", endKeys=[dict(press=dict(key="F10"))], maskedCells=[], openRow=dict(by="key", keys=[]))
        head = b"\x03\x5f\x01\x01" + struct.pack("<IHH", 1, 65, 9) + bytes(20) + b"LAST".ljust(11, b"\0") + b"C" + bytes(4) + bytes([8, 0]) + bytes(14) + b"\r"
        home = pathlib.Path(self.top.name) / "home"
        for folder, more in ((home, b""), (pathlib.Path(made["after"]), wrote)):
            folder.mkdir(exist_ok=True)
            (folder / "A.DBF").write_bytes(head + b" Oldest  " + more + b"\x1a")
        brain = one.Brain()
        self.addCleanup(brain.close)
        return brain("proof", map=m, before=str(home), after=str(made["after"]), asked=dict(name="ABC"), run=made["run"], again=None, bad="name")["bad"]

    def test_a_run_with_such_a_key_is_no_refusal(self):
        p = Program([(9, 5, "Name")], [BOX], BOX[:2])
        p.put = lambda code, same: "left"
        made = self.record(p)
        self.assertIn("did not take the key", made["stop"])
        self.assertEqual(self.fate(made)["fate"], "cannot_say")

    def test_a_box_that_changes_our_letters_says_no(self):
        def react(p, key):
            p.write(key)
            if key == "B":
                p.put_words(*BOX[:2], "??")

        made = self.record(Program([(9, 5, "Name")], [BOX], BOX[:2], react))
        self.assertEqual(self.fate(made), dict(fate="refused", how="its box did not take letter 2 of 3", left=[]))
        self.assertEqual([s["from"] for s in made["run"]["steps"]], ["name"] * 2)

    def test_a_change_somewhere_else_is_no_answer_of_the_box(self):
        def react(p, key):
            p.write(key)
            if key == "B":
                p.put_words(20, 5, "Something else")

        made = self.record(Program([(9, 5, "Name")], [BOX], BOX[:2], react))
        self.assertTrue(made["stop"])
        self.assertEqual(self.fate(made)["fate"], "cannot_say")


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
