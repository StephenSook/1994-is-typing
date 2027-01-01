"""The hands: one old program in one closed container. It runs inside the container and does only what it is told.

One line of JSON in, one line of JSON out. It holds no rule about forms, boxes, saving or danger: those live outside
(`learn/one.py` and the Rust crate `finder`). Files of a copy go to /out. The other side does not believe
what stands there (`learn/fetch.py`).
"""
import contextlib, hashlib, json, os, shutil, signal, sys, time

sys.path[:0] = ["/s/2a"]
import old

WORK = "/tmp/c"
KEYS = {**old.NAMED, "F11": (0x85, 0), "F12": (0x86, 0)}
RUN = 0.0005  # seconds the old program may run between two looks while a key waits for it
TICKS = {*b" 0123456789:./-\\|", *range(176, 224)}  # what a clock or a turning bar is made of. A letter is never part of one

class Patient(old.Old):
    """An emulator that we can hold still: `put` compares the screen and sends the key while the old program does not run.

    On a busy computer the emulator can say "timeout" to a look at its memory. A look changes nothing, so we look again.
    A key is never sent a second time here: nobody knows whether the first one went in."""

    pid = mem = ram = video = None
    gap = 0.0  # the longest time that the program ran without a look while a key of ours waited for it

    def read(self, at, size, tries=4):
        for left in reversed(range(tries)):
            try:
                return super().read(at, size)
            except OSError as e:
                if not left or "execute command: timeout" not in str(e):
                    raise
                time.sleep(0.25)

    # ---- the emulator held still ----
    def find(self):
        """Where the emulator keeps the memory of the old computer and its screen. A mark in a place that no program uses says it, and
        goes away again. A place that is found twice or not at all is not used, and then no key can be sent."""
        if self.pid is None:
            all = {int(p): open(f"/proc/{p}/stat").read().rsplit(")", 1)[1].split() for p in os.listdir("/proc") if p.isdigit()}
            [self.pid] = [p for p, stat in all.items() if int(stat[1]) == self.proc.pid]
            self.mem = os.open(f"/proc/{self.pid}/mem", os.O_RDWR)
        start, rows = int.from_bytes(self.read(old.PAGE_AT, 2), "little"), (self.read(old.ROWS, 1)[0] or 24) + 1
        page = (0xB0000 if self.read(old.MODE, 1)[0] == 7 else 0xB8000) + start
        self.ram = self.marked(0x4F0) - 0x4F0
        self.video = self.marked(page + rows * 160) - rows * 160 - start

    def marked(self, at):
        """The place in the emulator of these 16 bytes of the old computer."""
        was, mark = self.read(at, 16), os.urandom(16)
        self.write(at, mark)
        try:
            found = []
            with open(f"/proc/{self.pid}/maps") as maps:
                parts = [line.split() for line in maps]
            for where, rights, *_ in parts:
                a, b = (int(x, 16) for x in where.split("-"))
                keep = b""
                while rights.startswith("rw") and a < b:
                    try:
                        part = os.pread(self.mem, min(1 << 22, b - a), a)
                    except OSError:
                        break
                    if not part:
                        break
                    all = keep + part
                    i = all.find(mark)
                    while i >= 0:
                        found.append(a - len(keep) + i)
                        i = all.find(mark, i + 1)
                    keep, a = all[-15:], a + len(part)
            # Our own message to the emulator can still lie in its memory, so the place that follows the next write is the right one.
            other = os.urandom(16)
            self.write(at, other)
            found = [x for x in found if os.pread(self.mem, 16, x) == other]
        finally:
            self.write(at, was)
        if len(found) != 1:
            raise OSError(f"the memory of the old computer is found {len(found)} times")
        return found[0]

    @contextlib.contextmanager
    def held(self):
        """The whole emulator stands still in here."""
        os.kill(self.pid, signal.SIGSTOP)
        try:
            for task in os.listdir(f"/proc/{self.pid}/task"):
                while open(f"/proc/{self.pid}/task/{task}/stat").read().rsplit(")", 1)[1].split()[0] != "T":
                    pass
            yield
        finally:
            os.kill(self.pid, signal.SIGCONT)

    def held_frame(self):
        """The same as `frame`, from the memory of the emulator itself. Its web address does not answer while it is held."""
        web, self.read = self.read, lambda at, n: os.pread(self.mem, n, self.video + at - 0xB8000 if at >= 0xB8000 else self.video + at - 0xB0000 if at >= 0xB0000 else self.ram + at)
        try:
            return self.frame()
        finally:
            self.read = web

    def put(self, code, same, limit=6.0):
        """One key, only on the screen that `same` says yes to. "moved": it is another screen, and nothing went in.

        The emulator is held while the screen is compared and the key is put in. Until the program takes the key, it runs only for a moment
        between two looks. When it draws something else first, the key is taken back. "left": the program did not want the key, and it
        is taken back too. The gap that stays is one such moment: the program can draw and take the key in it."""
        if not self.drained(limit):
            return "left"
        if self.ram is None:
            self.find()
        ring = self.ram + old.RING
        low, high = (int.from_bytes(self.read(old.LIMITS, 4)[i : i + 2], "little") for i in (0, 2))
        if low != 0x1E or not low < high <= 0x100:
            raise old.WrongMode("the keyboard ring is somewhere else")

        def equal():
            try:
                return same(self.held_frame())
            except old.WrongMode:
                return False

        number = lambda at: int.from_bytes(os.pread(self.mem, 2, at), "little")
        with self.held():
            tail = number(ring + 2)
            fine = number(ring) == tail and low <= tail < high and equal()
            if fine:
                after = low if tail + 2 >= high else tail + 2
                os.pwrite(self.mem, bytes([code[1], code[0]]), self.ram + 0x400 + tail)
                os.pwrite(self.mem, after.to_bytes(2, "little"), ring + 2)
        if not fine:
            if not any(self.held_frame()["cells"] == self.frame()["cells"] for _ in range(4)):
                self.ram = None  # the emulator keeps the screen somewhere else now, so it is looked for again
            return "moved"
        end, ran = time.time() + limit, time.monotonic()
        while True:
            time.sleep(RUN)
            with self.held():
                now = time.monotonic()
                self.gap, ran = max(self.gap, now - ran), None
                if number(ring) != tail or number(ring + 2) != after:
                    return "taken"  # or thrown away with all keys that waited, and then nothing happens
                late = time.time() > end
                if late or not equal():
                    if number(ring + 2) == after:
                        os.pwrite(self.mem, tail.to_bytes(2, "little"), ring + 2)
                    return "left" if late else "moved"
            ran = time.monotonic()


def contents(top):
    """What each file of a folder holds, as a number that is another one when a byte is another one."""
    got = {}
    for at, _, names in os.walk(top):
        for path in (os.path.join(at, n) for n in names if n != ".gitkeep"):
            with open(path, "rb") as f:
                got[os.path.relpath(path, top).upper()] = hashlib.file_digest(f, "sha256").digest()
    return got


class Hands:
    first = {}  # what every file held before the program started

    def __init__(self):
        self.p, self.seen, self.keys, self.changes, self.ignore = None, {}, 0, [], ()

    def start(self, lines, letters, conf, keep=False):
        self.lines, self.letters, self.conf = lines, letters, conf
        self.first = contents(WORK if keep else "/prog")
        self.p = Patient("/prog", lines, letters, {"machine": "svga_s3", **conf}, work=WORK, keep=keep, helper="/opt/x")
        self.stat()
        self.changes = []
        return {}

    def again(self):
        """Start the program again on the files of this copy, as after a night."""
        self.p.stop()
        return self.start(self.lines, self.letters, self.conf, keep=True)

    def stat(self):
        """Which files changed since the last look, and after which key. A hint for the save key, never proof."""
        now = {}
        for top, _, names in os.walk(WORK):
            for n in names:
                s = os.stat(os.path.join(top, n))
                now[os.path.relpath(os.path.join(top, n), WORK).upper()] = (s.st_size, s.st_mtime_ns)
        for n, s in now.items():
            if self.seen.get(n) != s:
                self.changes.append([n, self.keys])
        self.changes += [[n, self.keys] for n in self.seen if n not in now]  # a file that is gone
        self.seen = now

    def changed(self):
        """The files that hold something else than at the start, or are new, or are gone. A program can write a file again with the same
        bytes, and that is no change."""
        now = contents(WORK)
        return sorted(n for n in {*now, *self.first} if now.get(n) != self.first.get(n))

    def still(self, limit=6.0, ignore=(), quiet=0.1):
        """The screen once nothing moved for a moment. `ignore` holds the places of a clock."""
        end, since, last, f, self.ignore = time.time() + limit, time.time(), None, None, ignore
        while time.time() < end:
            try:
                f = self.p.frame()
            except old.WrongMode as e:
                f, last = {"picture": str(e)}, None
                time.sleep(0.05)
                continue
            now = self.parts(f, ignore)
            if now != last:
                last, since = now, time.time()
            elif time.time() - since > quiet:
                break
            time.sleep(0.01)
        self.stat()
        if "picture" in f:
            return f
        return {"rows": f["rows"], "cursor": f["cursor"], "changes": len(self.changes), "cells": f["cells"].hex(), "colours": f["colours"].hex(), "print": self.print(f), "whole": self.whole(f)}

    def parts(self, f, ignore):
        """What has to be the same for the same screen. `ignore` holds the places of a clock, and only its digits and marks may change
        there: a letter that comes into such a place is another screen."""
        cells = bytearray(f["cells"])
        for i in ignore:
            if i < len(cells) and cells[i] in TICKS:
                cells[i] = 0
        return bytes(cells), bytes(f["colours"]), tuple(f["cursor"])

    def print(self, f):
        return hashlib.sha256(repr(self.parts(f, self.ignore)).encode()).hexdigest()

    @staticmethod
    def whole(f):
        """The whole screen, with every place that moves by itself. A digit of a clock can be the name of a key a moment later."""
        return hashlib.sha256(repr((bytes(f["cells"]), bytes(f["colours"]), tuple(f["cursor"]))).encode()).hexdigest()

    def key(self, seen, name=None, byte=None):
        """One key: a name, or one letter as its byte in the letter table. It goes in only on exactly the screen that was `seen`, the one
        that the other side looked at when it allowed the key. This is the only way to send anything."""
        code = KEYS[name] if name else (old.scan_of(chr(byte)) if byte < 127 else 0, byte)
        said = self.p.put(code, lambda f: self.whole(f) == seen)
        self.keys += said == "taken"
        return {"moved": said == "moved", "taken": said == "taken", "gap": self.p.gap}

    def letter(self, seen, byte, limit=0.2):
        """One letter, and then a moment until it shows."""
        got = self.key(seen, byte=byte)
        end = time.time() + limit
        while got.get("taken") and time.time() < end:
            try:
                if self.whole(self.p.frame()) != seen:
                    break
            except old.WrongMode:
                break
            time.sleep(0.004)
        return got

    def keep(self, name):
        """A frozen copy of the shop's files, for the checker outside."""
        shutil.copytree(WORK, f"/out/{name}", symlinks=True)  # a link stays a link, and is refused outside
        self.stat()
        return {"changes": self.changes, "keys": self.keys}

    def stop(self):
        self.p.stop()
        return {}


def main():
    hands, answer = Hands(), os.dup(1)
    os.dup2(2, 1)  # nothing but answers may reach the other side
    for line in sys.stdin:
        ask = json.loads(line)
        try:
            got = getattr(hands, ask.pop("do"))(**ask)
        except (Exception, SystemExit) as e:
            got = {"error": f"{type(e).__name__}: {e}"}
        os.write(answer, (json.dumps(got) + "\n").encode())
    if hands.p:
        hands.p.stop()


if __name__ == "__main__":
    main()
