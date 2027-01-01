"""Hand-built records keep the generator out of the reference tests."""

import struct
import unittest

from reader import dbf, stock


def one(kind, cell, version=3, places=0):
    header = struct.pack("<B3xIHH20x", version, 1, 65, 1 + len(cell))
    field = struct.pack("<11sc4xBB14x", b"A", kind, len(cell), places)
    return header + field + b"\r " + cell + b"\x1a"


class Formats(unittest.TestCase):
    def test_fields(self):
        for kind, raw, value in [(b"D", b"20000229", "20000229"), (b"D", b" " * 8, ""),
                                 (b"N", b"   ", ""), (b"L", b"Y", "T"), (b"C", b"\x82 ", "é")]:
            self.assertEqual(dbf(one(kind, raw)), [{"A": value}])
        self.assertEqual(dbf(one(b"N", b" -1.20", places=2)), [{"A": "-1.20"}])
        self.assertEqual(dbf(one(b"C", b"\x84"), page="cp860"), [{"A": "ã"}])

    def test_padding_and_wraps(self):
        self.assertEqual(dbf(one(b"C", b" x ")), [{"A": " x"}])
        memo = bytes(512) + b"A\x8d\nB\r\nC\x1a"
        self.assertEqual(dbf(one(b"M", b"         1", 0x83), memo), [{"A": "A B\nC"}])

    def test_bad_stock_number(self):
        with self.assertRaises(ValueError):
            stock(b" " * 144 + b"      1" + b" " * 19 + b"X" + b" " * 69)

    def test_no_guess(self):
        book = one(b"C", b"a")
        for data in [book[:-2], book + b"!", one(b"N", b"**"), one(b"D", b"19000229")]:
            with self.assertRaises(ValueError):
                dbf(data)
        self.assertEqual(dbf(book[:65] + b"*x"), [None])

    def test_clip(self):
        wide = one(b"C", b"x", places=1)
        data = wide[:10] + b"\x02\x01" + wide[12:-1] + b" " * 256
        self.assertEqual(dbf(data), [{"A": "x"}])

    def test_memos(self):
        for version, index, header, body in [
            (0x83, 1, bytes(512), b"X\x1a\x1a"),
            (0x8b, 1, struct.pack("<20xH490x", 512), bytes.fromhex("ffff08000900000058")),
            (0xf5, 8, struct.pack(">6xH504x", 64), struct.pack(">IIc", 1, 1, b"X")),
        ]:
            data = one(b"M", str(index).encode().rjust(10), version)
            self.assertEqual(dbf(data, header + body), [{"A": "X"}])
            with self.assertRaises(ValueError):
                dbf(data, header + body[:1])

    def test_stock(self):
        data = bytearray(240)
        data[120:144] = b"board".ljust(24)
        data[144:151] = b"    450"
        data[170:184] = b"900099".rjust(14)
        data[226:230] = bytes.fromhex("8b010000")
        row, free = stock(data + b" " * 120)
        self.assertIsNone(free)
        self.assertEqual((row["DESC"], row["PRICE"], row["SALE"]), ("board", "4.50", "3.95"))
        with self.assertRaises(ValueError):
            stock(data[:-1])


if __name__ == "__main__":
    unittest.main()
