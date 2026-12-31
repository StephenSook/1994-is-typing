"""What an empty box says about itself, and where a form ends. python3 learn/test_walk.py"""
import pathlib, sys, types, unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from walk import Walk, guess


class Guess(unittest.TestCase):
    def test_one_mark_with_two_places_is_a_price(self):
        for empty in ("    .  ", "   0.00", "    ,  "):
            got = guess(empty, "Price")
            self.assertEqual((got["kind"], got["places"], "mask" in got), ("number", 2, False), empty)

    def test_other_marks_are_a_pattern(self):
        for empty, mask in (("  .   ", "99.999"), ("   .   .   -  ", "999.999.999-99"), ("     -   ", "99999-999")):
            self.assertEqual(guess(empty, "x").get("mask"), mask)


class Pages(unittest.TestCase):
    def walk(self, places):
        """The boxes of a form, in the order that the cursor visits them."""
        w, left = Walk(), [list(p) for p in places]
        w.known = {tuple(p): dict(value="", whose="kept", how="") for p in places}
        w.gone = lambda c: False
        here = lambda: ("box", dict(here=left[0])) if left else ("nothing", dict(here=None))
        blank = dict(cells="20" * 2000, colours="07" * 2000, changes=0, rows=25, cursor=[0, 0])
        c = types.SimpleNamespace(f=blank, keys=[], idle=[], form=None, new_words=lambda b: None, look=lambda before=None: dict(here=left[0]), press=lambda *a, **k: left.pop(0), where=lambda *a: here())
        trail, why = w.run(c)
        return [t["at"] for t in trail], why

    def test_a_form_ends_where_a_box_stands_in_the_place_of_another(self):
        got, why = self.walk([(4, 0, 14), (4, 15, 24), (4, 10, 20)])
        self.assertEqual(got, [(4, 0, 14), (4, 15, 24)])
        self.assertIn("another page", why)

    def test_the_next_row_of_a_list_is_another_record(self):
        got, why = self.walk([(4, 0, 14), (4, 15, 24), (5, 0, 14)])
        self.assertEqual((len(got), why), (2, "the next row of a list"))

    def test_a_form_of_several_rows_goes_on(self):
        self.assertEqual(len(self.walk([(4, 0, 14), (5, 0, 14), (6, 0, 14)])[0]), 3)


if __name__ == "__main__":
    unittest.main()
