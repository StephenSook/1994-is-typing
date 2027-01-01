"""Break one read at a time, in memory, without editing either crate."""

import sys
import unittest
from pathlib import Path
from unittest.mock import patch

import compare
from cases import Case
from generate import generated, witnesses
from test_reader import one


def fault(side):
    # Keep the book identical. Misconfigure just one decoder.
    book = Case("letter", one(b"C", b"\x84"), page="cp860")
    if side == "python":
        decode = compare.reader.field
        with patch.object(compare.reader, "field",
                          lambda k, raw, page, v, memo: decode(k, raw, "cp437", v, memo)):
            return compare.run([book])
    request = compare.rust_input
    with patch.object(compare, "rust_input", lambda c: request(c._replace(page="cp437"))):
        return compare.run([book])


class Compare(unittest.TestCase):
    def test_saved_bytes(self):
        folder = Path(__file__).with_name("small")
        for case in witnesses():
            # The empty tables are smaller than the extra examples with a row.
            if case.name in ("iv", "memo-version") and len(case.data) > 65:
                continue
            name = case.name + (".TBL" if case.key == "STOCK" else ".DBF")
            self.assertEqual((folder / name).read_bytes(), case.data)
            if case.memo:
                self.assertEqual((folder / f"{case.name}.{case.extension}").read_bytes(), case.memo)

    def test_reduced_cases(self):
        small = list(witnesses())
        self.assertIn("heading", {case.name for case in small})
        self.assertEqual(compare.run(small), 0)
        self.assertEqual(compare.run(small, strict=True), 1)

    def test_old_memo_faults(self):
        # Rust took both once. Now both readers refuse them, and they must not come back as known differences.
        case = next(c for c in witnesses() if c.name == "fpt-header")
        left = compare.python_read(case)
        self.assertEqual(compare.judge(case, left, {"error": "BadHeader", "at": 65}), "agree")
        self.assertEqual(compare.judge(case, left, [[1, "", {"A": ""}]]), "unexpected")
        for case in (c for c in witnesses() if c.name == "memo-version"):
            left = compare.python_read(case)
            self.assertEqual(compare.judge(case, left, {"error": "BadHeader", "at": 0}), "agree")
            for shown in ([], [[1, "", {"A": ""}]]):
                self.assertEqual(compare.judge(case, left, shown), "unexpected")

    def test_seed(self):
        books = list(generated(23, 100))
        self.assertEqual(books, list(generated(23, 100)))
        self.assertNotEqual(books, list(generated(24, 100)))
        self.assertEqual(len({book.data for book in books}), len(books))

    def test_whole_register(self):
        book = next(generated(12, 1))
        self.assertIsInstance(compare.python_read(book), list)
        self.assertIsInstance(compare.python_read(book._replace(data=book.data[:-120])), dict)

    def test_real_read_and_two_faults(self):
        # The same byte means a different letter on these two machines.
        book = Case("letter", one(b"C", b"\x84"), page="cp860")
        self.assertEqual(compare.run([book]), 0)
        for side in ("python", "rust"):
            with self.subTest(side=side):
                self.assertEqual(fault(side), 1)


if __name__ == "__main__":
    if sys.argv[1:] in (["python"], ["rust"]):
        sys.exit(fault(sys.argv[1]))
    unittest.main()
