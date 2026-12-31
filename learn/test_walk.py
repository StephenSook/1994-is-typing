"""What an empty box says about itself, and where a form ends. python3 learn/test_walk.py"""
import pathlib, sys, types, unittest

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
    def walk(self, places, no=lambda at: None, writes=0):
        """The boxes of a form, in the order that the cursor visits them. `no`: what the gate says. `writes`: after so many boxes a file changes."""
        w, left = Walk(), [list(p) for p in places]
        w.known = {tuple(p): dict(value="", whose="kept", how="") for p in places}
        w.gone = lambda c: False
        here = lambda: ("box", dict(here=left[0])) if left else ("nothing", dict(here=None))
        blank = dict(cells="20" * 2000, colours="07" * 2000, changes=0, rows=25, cursor=[0, 0])
        c = types.SimpleNamespace(f=blank, keys=[], idle=[], form=None, new_words=lambda b: None, look=lambda before=None: dict(here=left[0]), press=lambda *a, **k: left.pop(0), where=lambda *a: here())
        c.opened, c.asked, c.changed = [], [], lambda: bool(writes) and len(places) - len(left) >= writes
        c.begin = lambda at: setattr(c, "wrote", c.changed())

        def prove(at):
            c.asked.append(at)
            if no(at):
                raise no(at)

        c.prove = prove
        trail, why = w.run(c)
        self.assertEqual([list(a) for a in c.asked[: len(trail)]], [list(t["at"]) for t in trail], "every box had to prove itself")
        return [t["at"] for t in trail], why

    MENU = (2, 40, 27)

    def test_the_first_place_after_a_save_is_no_box(self):
        no = lambda at: one.Ended("it waited there before") if at == self.MENU else None
        self.assertEqual(self.walk([(4, 0, 14), (6, 0, 14), self.MENU], no, writes=2), ([(4, 0, 14), (6, 0, 14)], "saved"))
        self.assertEqual(self.walk([(4, 0, 14), (6, 0, 14), self.MENU], no), ([(4, 0, 14), (6, 0, 14)], "the form is over"))

    def test_a_place_that_nobody_can_prove_stops_the_walk(self):
        got, why = self.walk([(4, 0, 14), self.MENU, (6, 0, 14)], lambda at: one.Unproven("no") if at == self.MENU else None)
        self.assertEqual(got, [(4, 0, 14)])
        self.assertIn("no proven box", why)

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
    """An old program with one box and a menu line right of it. `leave`: after so many letters the menu has the cursor."""

    def __init__(self, leave=99, other=99):
        self.cells, self.at, self.got, self.leave, self.other = bytearray(b" " * 2000), (4, 10), [], leave, other

    def frame(self):
        return dict(rows=25, cells=bytes(self.cells), colours=b"\x07" * 2000, cursor=list(self.at))

    def cursor(self):
        return tuple(self.at)

    def push(self, keys):
        self.got += [k[1] for k in keys]
        if keys[0][1] >= 32 and self.at[0] == 4:
            self.cells[4 * 80 + self.at[1]] = keys[0][1]
            self.at = (4, self.at[1] + 1)
        if len(self.got) == self.other:
            self.cells[9] = 33
        if len(self.got) == self.leave:
            self.at = (12, 3)

    def drained(self, _):
        return True


class Fingers(unittest.TestCase):
    """The last look before each key happens inside the container, because a program can go on between two questions."""

    def hands(self, p):
        h = hands.Hands()
        h.p = p
        return h, h.print(p.frame())

    BOX = [4, 10, 8]

    def test_a_whole_text_goes_in(self):
        h, seen = self.hands(p := Screen())
        self.assertEqual(h.type(list(b"ABCD"), self.BOX, seen), dict(typed=4, silent=[], last=b"ABC     ".hex()))
        self.assertEqual(bytes(p.got), b"ABCD")

    def test_nothing_goes_in_on_another_screen(self):
        h, _ = self.hands(p := Screen())
        self.assertEqual([h.type([65], self.BOX, "old"), h.key(name="Enter", seen="old"), h.wipe("Delete", 3, self.BOX, "old")], [dict(moved=True)] * 3)
        self.assertEqual(p.got, [])

    def test_the_text_stops_when_the_cursor_leaves_or_something_else_changes(self):
        for how in (dict(leave=2), dict(other=2)):
            h, seen = self.hands(p := Screen(**how))
            self.assertEqual((h.type(list(b"ABCD"), self.BOX, seen)["typed"], bytes(p.got)), (2, b"AB"), how)

    def test_deleting_stops_when_the_cursor_leaves(self):
        h, seen = self.hands(p := Screen(leave=2))
        self.assertEqual((h.wipe("Delete", 9, self.BOX, seen), len(p.got)), (dict(pressed=2), 2))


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
