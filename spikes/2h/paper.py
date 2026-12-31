"""Reads what PRNCATCH.COM caught, from the emulator's memory, while the old program runs."""
import time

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


def lines(raw, letters):
    """The printed text as lines, without printer commands. Each form feed starts a new page."""
    out, i = "", 0
    while i < len(raw):
        b = raw[i]
        if b == 27:  # ESC and one letter; the ones that carry a number are listed
            i += 3 if raw[i + 1 : i + 2] in (b"W", b"x", b"k", b"t", b"R", b"3", b"A", b"J", b"C", b"-", b"!", b"p", b"S", b"U", b"l", b"Q", b"N") else 2
            continue
        out += "\n" if b == 10 else "\f" if b == 12 else "\r" if b == 13 else "" if b < 32 else letters[b]
        i += 1
    rows = []
    for row in out.split("\n"):  # a lone carriage return means: print over the same line again
        parts = [x for x in row.rstrip("\r").split("\r")]
        width = max(map(len, parts))
        rows.append("".join(next((x[c] for x in reversed(parts) if c < len(x) and x[c] != " "), " ") for c in range(width)).rstrip())
    return rows
