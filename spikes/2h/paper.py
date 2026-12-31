"""Reads what PRNCATCH.COM caught, from the emulator's memory, while the old program runs."""
import time, unicodedata

SIZE = 16384


class Paper:
    def __init__(self, p, limit=5):
        """Find the helper: it owns interrupt 17h, and its name stands at offset 103h of that segment."""
        end = time.time() + limit
        while True:
            self.at = int.from_bytes(p.read(0x5E, 2), "little") * 16
            if p.read(self.at + 0x103, 8) == b"1994PRN1":
                break
            if time.time() > end:
                raise SystemExit("the printer helper is not in memory")
            time.sleep(0.05)
        self.p, self.got = p, b""
        self.ring = self.at + int.from_bytes(p.read(self.at + 0x10D, 2), "little")

    def counts(self):
        raw = self.p.read(self.at + 0x10F, 10)
        return dict(zip(("total", "taken", "closed", "lost", "asked"), (int.from_bytes(raw[i : i + 2], "little") for i in range(0, 10, 2))))

    def take(self):
        """Move everything new out of the ring. Returns the new bytes."""
        c = self.counts()
        n, start = (c["total"] - c["taken"]) % 65536, c["taken"] % SIZE
        if not n:
            return b""
        new = self.p.read(self.ring + start, min(n, SIZE - start))
        if len(new) < n:
            new += self.p.read(self.ring, n - len(new))
        self.p.write(self.at + 0x111, c["total"].to_bytes(2, "little"))
        self.got += new
        return new

    def wait(self, quiet=1.5, limit=20):
        """Take until nothing came for `quiet` seconds."""
        last = end = time.time()
        end += limit
        while time.time() < end and (not self.got or time.time() - last < quiet):
            if self.take():
                last = time.time()
            time.sleep(0.05)
        return self.got


# Camera3 makes its accents the old way: the letter, one step back, then the mark on top.
MARKS = {"'": "\u0301", "`": "\u0300", "^": "\u0302", "~": "\u0303", ",": "\u0327", '"': "\u0308"}
# ESC and one letter; these carry one more byte
ONE_MORE = b"WxktR3AJC-!pSUlQN"


def lines(raw, letters):
    """The printed text as lines, without printer commands. A form feed starts a new page."""
    out, i = "", 0
    while i < len(raw):
        b = raw[i]
        i += 1
        if b == 27:
            i += 2 if raw[i : i + 1] and raw[i] in ONE_MORE else 1
        elif b == 8 and out and i < len(raw):
            mark = letters[raw[i]]
            i += 1
            out = out[:-1] + unicodedata.normalize("NFC", out[-1] + MARKS[mark]) if mark in MARKS else out[:-1] + mark
        elif b in (10, 12, 13) or b >= 32:
            out += letters[b] if b >= 32 else chr(b)
    rows = []
    for row in out.split("\n"):  # a lone carriage return means: print over the same line again
        parts = row.rstrip("\r").split("\r")
        width = max(map(len, parts))
        rows.append("".join(next((x[c] for x in reversed(parts) if c < len(x) and x[c] != " "), " ") for c in range(width)).rstrip())
    return rows
