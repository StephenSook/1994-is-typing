"""What an empty box says about itself, and where a form ends. python3 learn/test_walk.py"""
import contextlib, os, pathlib, sys, tempfile, types, unittest

sys.path[:0] = [str(pathlib.Path(__file__).resolve().parent), str(pathlib.Path(__file__).resolve().parents[1] / "spikes/2a")]
import hands, one
from walk import Walk, guess


class Guess(unittest.TestCase):
    def test_one_mark_with_two_places_is_a_price(self):
        for empty in ("    .  ", "   0.00", "    ,  "):
            got = guess(empty, "Price")
            self.assertEqual((got["kind"], got["places"], "mask" in got), ("number", 2, False), empty)

    def test_other_marks_are_a_pattern(self):
        for empty, mask in (("  .   ", "99.999"), ("   .   .   -  ", "999.999.999-99"), ("     -   ", "99999-999")):
            self.assertEqual(guess(empty, "x").get("mask"), mask)

    def test_three_places_for_a_year_are_no_date(self):
        got = guess("  -  -   ", "Number")
        self.assertEqual((got["kind"], got.get("mask"), got["slots"]), ("digits", "99-99-999", 7))

    def test_a_date_has_two_or_four_places_for_the_year(self):
        for empty, year in (("  /  /  ", 2), ("  /  /    ", 4), ("  .  .  ", 2), ("12/05/99  ", 2), ("12/05/1999", 4), ("  /  /      ", None)):
            got = guess(empty, "Born")
            self.assertEqual(got.get("yearDigits"), year, empty)


class Pages(unittest.TestCase):
    def walk(self, places, no=lambda at: None, writes=0, last="nothing", gone=False):
        """The boxes of a form, in the order that the cursor visits them. `no`: what the gate says. `writes`: after so many boxes a file changes."""
        w, left = Walk(), [list(p) for p in places]
        w.known = {tuple(p): dict(value="", whose="kept", how="") for p in places}
        w.gone = lambda c: gone and not left
        here = lambda: ("box", dict(here=left[0], label=None)) if left else (last, dict(here=[10, 13, 1]))
        blank = dict(cells="20" * 2000, colours="07" * 2000, changes=0, rows=25, cursor=[0, 0])
        c = types.SimpleNamespace(f=blank, keys=[], idle=[], form=None, new_words=lambda b: None, look=lambda before=None: dict(here=left[0] if left else [10, 13, 1]), press=lambda *a, **k: left.pop(0), where=lambda *a: here())
        c.opened, c.asked, c.changed = [], [], lambda: bool(writes) and len(places) - len(left) >= writes
        c.begin = lambda at: setattr(c, "wrote", c.changed())

        def prove(at):
            c.asked.append(at)
            if no(at):
                raise no(at)

        c.prove = prove
        if last == "window":  # the last box is new, and a menu in the colours of a window comes after it
            new = w.known.pop(tuple(places[-1]))
            w.one_box = lambda c, at, label, seen: (left.pop(0), (dict(new, at=at), "window"))[1]
        trail, why = w.run(c)
        self.known = w.known
        self.assertEqual([list(a) for a in c.asked[: len(trail)]], [list(t["at"]) for t in trail], "every box had to prove itself")
        return [t["at"] for t in trail], why

    MENU = (2, 40, 27)

    def test_the_first_place_after_a_save_is_no_box(self):
        no = lambda at: one.Ended("it waited there before") if at == self.MENU else None
        self.assertEqual(self.walk([(4, 0, 14), (6, 0, 14), self.MENU], no, writes=2), ([(4, 0, 14), (6, 0, 14)], "a file changed"))
        self.assertEqual(self.walk([(4, 0, 14), (6, 0, 14), self.MENU], no), ([(4, 0, 14), (6, 0, 14)], "the form is over"))

    def test_the_last_box_is_kept_when_a_menu_comes_after_the_save(self):
        for gone in (False, True):
            places = [(4, 0, 14), (6, 0, 14), (8, 0, 2)]
            self.assertEqual(self.walk(places, writes=3, last="window", gone=gone), (places, "a file changed"))
            self.assertIn((8, 0, 2), self.known)

    def test_a_place_that_nobody_can_prove_stops_the_walk(self):
        got, why = self.walk([(4, 0, 14), self.MENU, (6, 0, 14)], lambda at: one.Unproven("no") if at == self.MENU else None)
        self.assertEqual(got, [(4, 0, 14)])
        self.assertIn("not taken for a box", why)

    def test_a_form_ends_where_a_box_stands_in_the_place_of_another(self):
        got, why = self.walk([(4, 0, 14), (4, 15, 24), (4, 10, 20)])
        self.assertEqual(got, [(4, 0, 14), (4, 15, 24)])
        self.assertIn("another page", why)

    def test_the_next_row_of_a_list_is_another_record(self):
        got, why = self.walk([(4, 0, 14), (4, 15, 24), (5, 0, 14)])
        self.assertEqual((len(got), why), (2, "the next row of a list"))

    def test_a_form_of_several_rows_goes_on(self):
        self.assertEqual(len(self.walk([(4, 0, 14), (5, 0, 14), (6, 0, 14)])[0]), 3)


class Screen:
    """An old program with one box."""

    def __init__(self):
        self.cells, self.at, self.got, self.gap = bytearray(b" " * 2000), (4, 10), [], 0

    def frame(self):
        return dict(rows=25, cells=bytes(self.cells), colours=b"\x07" * 2000, cursor=list(self.at))

    def cursor(self):
        return tuple(self.at)

    def put(self, code, same):
        """The held way: the look and the key are one step."""
        if not same(self.frame()):
            return "moved"
        self.got.append(code[1])
        if code[1] >= 32 and self.at[0] == 4:
            self.cells[4 * 80 + self.at[1]] = code[1]
            self.at = (4, self.at[1] + 1)
        return "taken"


class Fingers(unittest.TestCase):
    """The last look before each key happens inside the container, while the program is held."""

    def hands(self, p):
        h = hands.Hands()
        h.p = p
        return h, h.whole(p.frame())

    def test_a_key_goes_in_only_on_the_screen_that_was_seen(self):
        h, seen = self.hands(p := Screen())
        self.assertEqual([h.letter("old", 65)["moved"], h.key("old", name="Enter")["moved"]], [True] * 2)
        self.assertEqual(h.letter(seen, 65)["moved"], False)
        self.assertEqual([h.letter(seen, 66)["moved"], h.key(seen, name="Delete")["moved"]], [True] * 2, "its own letter made another screen")
        self.assertEqual((bytes(p.got), h.keys), (b"A", 1))

    def test_nothing_can_be_sent_without_a_screen(self):
        h, _ = self.hands(Screen())
        for send in (lambda: h.key(name="Enter"), lambda: h.letter(byte=65)):
            self.assertRaises(TypeError, send)

    def test_the_whole_screen_counts_also_where_it_moves(self):
        h, seen = self.hands(p := Screen())
        h.ignore = [5, 6]
        for cells, colours, at in ((b"59", 7, (4, 10)), (b"  ", 0x70, (4, 10)), (b"  ", 7, (4, 11))):
            p.cells[5:7], p.at = cells, at
            f = dict(p.frame(), colours=bytes([colours]) * 2000)
            self.assertNotEqual(h.whole(f), seen)
        p.cells[5:7], p.at = b"59", (4, 10)
        self.assertEqual((h.key(seen, name="Enter")["moved"], p.got), (True, []), "a clock that ticks is another screen for a key")


class Held(unittest.TestCase):
    """The key and the emulator's memory. The emulator is played by two pieces of memory, and `held` lets it go on."""

    def patient(self, act):
        p = hands.Patient.__new__(hands.Patient)
        f = tempfile.TemporaryFile()
        self.addCleanup(f.close)
        f.write(bytes(8192))
        f.flush()
        p.mem, p.ram, p.video, p.turns = f.fileno(), 0, 4096, 0
        for at, data in ((0x449, b"\x03"), (0x44A, b"\x50\x00"), (0x484, b"\x18"), (0x480, b"\x1e\x00\x3e\x00"), (0x41A, b"\x1e\x00\x1e\x00")):
            os.pwrite(p.mem, data, at)
        p.read = lambda at, n: os.pread(p.mem, n, 4096 + at - 0xB8000 if at >= 0xB8000 else at)

        @contextlib.contextmanager
        def held():
            p.turns += 1
            act(p)
            yield

        p.held, p.drained = held, lambda limit: True
        return p

    def ring(self, p):
        return tuple(int.from_bytes(os.pread(p.mem, 2, at), "little") for at in (0x41A, 0x41C))

    def take(self, p):
        os.pwrite(p.mem, os.pread(p.mem, 2, 0x41C), 0x41A)

    def test_a_key_that_the_program_takes(self):
        p = self.patient(lambda p: p.turns == 3 and self.take(p))
        self.assertEqual(p.put((0x1E, 65), lambda f: True), "taken")
        self.assertEqual((os.pread(p.mem, 2, 0x41E), self.ring(p)), (b"A\x1e", (0x20, 0x20)))

    def test_nothing_goes_in_on_another_screen(self):
        p = self.patient(lambda p: None)
        self.assertEqual((p.put((0x1E, 65), lambda f: False), self.ring(p)), ("moved", (0x1E, 0x1E)))

    def test_a_key_is_taken_back_when_the_program_draws_first(self):
        p = self.patient(lambda p: p.turns == 4 and os.pwrite(p.mem, b"D", 4096))
        self.assertEqual((p.put((0x1E, 65), lambda f: f["cells"][0] == 0), self.ring(p)), ("moved", (0x1E, 0x1E)))

    def test_a_key_that_nobody_wants_is_taken_back(self):
        p = self.patient(lambda p: None)
        self.assertEqual((p.put((0x1E, 65), lambda f: True, limit=0.02), self.ring(p)), ("left", (0x1E, 0x1E)))

    def test_no_key_goes_behind_another_one(self):
        p = self.patient(lambda p: os.pwrite(p.mem, b"\x20\x00", 0x41C))
        self.assertEqual((p.put((0x1E, 65), lambda f: True), self.ring(p)), ("moved", (0x1E, 0x20)))


class Busy(unittest.TestCase):
    """The emulator is played by a list of answers."""

    def setUp(self):
        self.real, hands.time = hands.time, types.SimpleNamespace(sleep=lambda _: None)
        self.addCleanup(setattr, hands, "time", self.real)

    def old(self, answers):
        p, self.asked = hands.Patient.__new__(hands.Patient), []

        def call(method, *_):
            self.asked.append(method)
            return answers.pop(0)

        p._call = call
        return p

    BUSY = (500, b'{\n  "error": "Failed to execute command: timeout"\n}')

    def test_a_look_is_done_again_when_the_emulator_is_busy(self):
        self.assertEqual(self.old([self.BUSY, self.BUSY, (200, b"A")]).read(1, 1), b"A")

    def test_it_does_not_look_for_ever(self):
        with self.assertRaises(OSError):
            self.old([self.BUSY] * 9).read(1, 1)
        self.assertEqual(len(self.asked), 4)

    def test_another_fault_stops_at_once(self):
        with self.assertRaises(OSError):
            self.old([(404, b"no"), (200, b"A")]).read(1, 1)


if __name__ == "__main__":
    unittest.main()
