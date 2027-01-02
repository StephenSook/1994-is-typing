"""Replay small screens without starting an emulator."""
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[1] / "spikes/2a")]
from run_map import Stop, Typist


class Screen(Typist):
    def __init__(self, question=False):
        self.map = {
            "boxes": [{"key": "code", "column": "ID", "at": [1, 0, 2]},
                      {"key": "last_name", "column": "NAME", "at": [2, 0, 3]}],
            "expectTitle": {"row": 0, "col": 0, "text": "Entry"},
            "maskedCells": [], "keyColumn": "ID", "leaveKeys": [],
            "endKeys": [{"press": {"key": "Esc"}, "waitFor": "Menu"}],
            "afterSaveAnswers": [{"whenShown": "Again", "press": [{"text": "N"}],
                                  "line": {"row": 3, "col": 0, "width": 20, "text": "Again (Y/N)?"}}],
            "openRow": {"by": "key", "keys": [{"press": {"text": "{last_name}"}}, {"press": {"key": "Enter"}}]},
        }
        self.rows = ["Entry", "", "", ""]
        self.letters = bytes(range(128)).decode("ascii")
        self.sent, self.answered, self.gap = [], [], 0
        self.ask_again, self.row, self.p = question, 1, self

    def on(self, *event):
        pass

    def lines(self):
        return self.rows.copy()

    def cursor(self):
        return self.row, len(self.rows[self.row])

    def still(self):
        return {"cursor": self.cursor(), "cells": "".join(s.ljust(80) for s in self.rows).encode("ascii")}

    def wait_for(self, words, limit):
        return any(words in row for row in self.rows)

    def press(self, key, **kwargs):
        if isinstance(key, dict):
            return super().press(key)
        self.sent.append(key)
        if key == "Enter":
            self.advance()

    def type(self, value, **kwargs):
        self.sent.append(value)
        if self.row == 3:
            self.rows, self.row = ["Menu", "", "", ""], 0
        else:
            self.rows[self.row] = value
            if len(value) == 3:
                self.advance()

    def advance(self):
        if self.row == 1:
            self.row = 2
        elif self.ask_again:
            self.rows[3], self.row = "Again (Y/N)?", 3
        else:
            self.rows, self.row = ["Menu", "", "", ""], 0

    def record(self, value):
        self.fill({"code": "1", "last_name": value})
        self.save()


class LastBox(unittest.TestCase):
    def test_empty_short_and_full(self):
        for value, last in [("", ["Enter"]), ("AB", ["AB", "Enter"]), ("ABC", ["ABC"])]:
            with self.subTest(value=value):
                s = Screen()
                s.record(value)
                self.assertEqual(s.sent, ["1", "Enter", *last])

    def test_question_after_a_full_box(self):
        s = Screen(question=True)
        s.record("ABC")
        self.assertEqual(s.sent, ["1", "Enter", "ABC", "N"])

    def test_the_question_can_leave_the_cursor_in_the_box(self):
        s = Screen(question=True)

        def ask():
            if s.row == 1:
                s.row = 2
            else:
                s.rows[3] = "Again (Y/N)?"

        s.advance = ask
        s.fill({"code": "1", "last_name": "ABC"})
        self.assertEqual(s.sent, ["1", "Enter", "ABC"])

    def test_no_second_answer_when_the_question_stays(self):
        s = Screen(question=True)
        s.fill({"code": "1", "last_name": "ABC"})
        s.type = s.sent.append
        with self.assertRaises(Stop):
            s.save()
        self.assertEqual(s.sent, ["1", "Enter", "ABC", "N"])

    def test_a_value_too_long_cannot_spill_into_the_menu(self):
        s = Screen()
        with self.assertRaises(Stop):
            s.record("ABCD")
        self.assertNotIn("ABCD", s.sent)

    def test_a_lost_enter_must_not_be_retried_by_the_reopen_steps(self):
        s = Screen()
        del s.map["endKeys"][0]["waitFor"]
        s.advance = lambda: setattr(s, "row", 2)
        with self.assertRaises(Stop):
            s.record("AB")
        self.assertEqual(s.sent, ["1", "Enter", "AB", "Enter"])

    def test_lost_look_before_the_last_group(self):
        s = Screen()

        def lose(event, *args):
            if event == "box" and args == ("code", "matched"):
                s.rows[1] = "9"
        s.on = lose
        with self.assertRaises(Stop):
            s.record("ABC")
        self.assertEqual(s.sent, ["1", "Enter"])

    def test_lost_look_before_enter(self):
        s = Screen()
        send = s.type

        def change(value, **kwargs):
            send(value, **kwargs)
            if value == "AB":
                s.rows[1] = "9"

        s.type = change
        with self.assertRaises(Stop):
            s.record("AB")
        self.assertEqual(s.sent, ["1", "Enter", "AB"])

    def test_a_changed_question_stops(self):
        s = Screen(question=True)
        s.fill({"code": "1", "last_name": "ABC"})
        s.rows[3] = "Again (N/Y)?"
        with self.assertRaises(Stop):
            s.save()
        self.assertEqual(s.sent, ["1", "Enter", "ABC"])

    def test_escape_on_the_form_title_is_still_a_save_key(self):
        s = Screen()
        s.map["endKeys"][0]["waitFor"] = "Entry"
        s.advance = lambda: setattr(s, "row", 2)
        s.record("AB")
        self.assertEqual(s.sent, ["1", "Enter", "AB", "Enter", "Esc"])

    def test_named_lookup_replaces_implicit_key_and_skips_enter_if_full(self):
        for name, sent in [("AB", ["AB", "Enter"]), ("ABC", ["ABC"])]:
            with self.subTest(name=name), patch("run_map.time.sleep"):
                s = Screen()
                s.record(name)
                s.sent.clear()
                s.rows, s.row = ["Entry", "", "", ""], 2
                s.open_row("1")
                self.assertEqual(s.sent, sent)

    def test_unresolved_lookup_never_goes_to_the_keyboard(self):
        for text in ["{missing}", "{show-1}", "{last_name}x"]:
            s = Screen()
            s.map["openRow"]["keys"][0]["press"]["text"] = text
            with self.assertRaises(Stop):
                s.open_row("1")
            self.assertEqual(s.sent, [])

    def test_a_lookup_takes_every_box_key_of_the_contract_and_no_other(self):
        for key, good in [("a", True), ("lastName2", True), ("last_name", True), ("start_1", True), ("a" * 80, True), ("a" * 81, False),
                          ("last-name", False), ("show-1", False), ("2name", False), ("_name", False), ("Name", False), ("n\u00e3o", False), ("name\n", False), ("", False)]:
            with self.subTest(key=key):
                s = Screen()
                s.map["boxes"][1]["key"], s.values = key, {key: "AB"}
                s.map["openRow"]["keys"][0]["press"]["text"] = "{" + key + "}"
                if good:
                    self.assertEqual(s.lookup_values(), {0: (s.map["boxes"][1], "AB")})
                else:
                    with self.assertRaisesRegex(Stop, "unknown or private lookup text"):
                        s.lookup_values()

    def test_a_separate_lookup_box_has_its_own_position(self):
        with patch("run_map.time.sleep"):
            s = Screen()
            s.record("AB")
            s.rows, s.row = ["Menu", "", "", "", ""], 4
            s.sent.clear()
            frame = s.still
            s.still = lambda: dict(frame(), colours=bytes([7] * 320 + [112] * 3 + [7] * 77))
            s.open_row("1")
            self.assertEqual(s.sent, ["AB", "Enter"])

    def test_an_empty_place_without_a_box_is_not_a_lookup(self):
        s = Screen()
        s.record("AB")
        s.sent.clear()
        s.rows, s.row = ["Menu", "", "", "", ""], 4
        with self.assertRaises(Stop):
            s.open_row("1")
        self.assertEqual(s.sent, [])
