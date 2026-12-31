"""The hands: one old program in one closed container. It runs inside the container and does only what it is told.

One line of JSON in, one line of JSON out. It holds no rule about forms, boxes, saving or danger: those live outside
(`learn/one.py` and the Rust crate `finder`). Files of a copy go to /out. The other side does not believe
what stands there (`learn/fetch.py`).
"""
import hashlib, json, os, shutil, sys, time

sys.path[:0] = ["/s/2a"]
import old

WORK = "/tmp/c"
KEYS = {**old.NAMED, "F11": (0x85, 0), "F12": (0x86, 0)}


class Patient(old.Old):
    """On a busy computer the emulator can say "timeout" to a look at its memory. A look changes nothing, so we look again.
    A key is never sent a second time here: nobody knows whether the first one went in."""

    def read(self, at, size, tries=4):
        for left in reversed(range(tries)):
            try:
                return super().read(at, size)
            except OSError as e:
                if not left or "execute command: timeout" not in str(e):
                    raise
                time.sleep(0.25)


class Hands:
    def __init__(self):
        self.p, self.seen, self.keys, self.changes, self.ignore = None, {}, 0, [], ()

    def start(self, lines, letters, conf, keep=False):
        self.lines, self.letters, self.conf = lines, letters, conf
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
        self.seen = now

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
        return {"rows": f["rows"], "cursor": f["cursor"], "changes": len(self.changes), "cells": f["cells"].hex(), "colours": f["colours"].hex(), "print": self.print(f)}

    def parts(self, f, ignore):
        """What has to be the same for the same screen. `ignore` holds the places of a clock."""
        cells, colours = bytearray(f["cells"]), bytearray(f["colours"])
        for i in ignore:
            cells[i] = colours[i] = 0
        return bytes(cells), bytes(colours), tuple(f["cursor"])

    def print(self, f):
        return hashlib.sha256(repr(self.parts(f, self.ignore)).encode()).hexdigest()

    def moved(self, seen):
        """Is this another screen than the one that the other side looked at when it allowed the key? A slow program can draw late."""
        try:
            return self.print(self.p.frame()) != seen
        except old.WrongMode:
            return True

    def key(self, name=None, byte=None, seen=None):
        """One key: a name, or one letter as its byte in the letter table. With `seen` it goes in only on that screen."""
        if seen is not None and self.moved(seen):
            return {"moved": True}
        code = KEYS[name] if name else (old.scan_of(chr(byte)) if byte < 127 else 0, byte)
        self.p.push([code])
        self.keys += 1
        return {"taken": self.p.drained(1.0)}

    def type(self, letters, box, seen, ignore=()):
        """Letters into one box. The first goes in only on the screen that was `seen`, the others only while the cursor stands in the
        box and nothing around it changes. Says how many went in, and what stood in the box before the last one."""
        if self.moved(seen):
            return {"moved": True}
        row, col, size = box
        silent, around, last = [], None, b""
        a, b = row * 80 + col, row * 80 + col + size
        for n, byte in enumerate(letters):
            f = self.p.frame()
            r, c = f["cursor"]
            cells, colours, _ = self.parts(f, ignore)
            now = cells[:a] + cells[b:], colours[:a] + colours[b:]
            if r != row or not col <= c <= col + size or around not in (None, now):
                return {"typed": n, "silent": silent, "last": last.hex()}
            around, last, line = now, f["cells"][a:b], f["cells"][row * 80 : row * 80 + 80]
            self.key(byte=byte)
            end = time.time() + 0.2
            while self.p.cursor() == (r, c) and self.p.frame()["cells"][row * 80 : row * 80 + 80] == line:
                if time.time() > end:
                    silent.append(n)  # refused, or lost because the program was still drawing
                    break
                time.sleep(0.004)
        return {"typed": len(letters), "silent": silent, "last": last.hex()}

    def wipe(self, name, times, box, seen):
        """One key many times, like Backspace, only while the cursor stands in the box."""
        if self.moved(seen):
            return {"moved": True}
        row, col, size = box
        for n in range(times):
            r, c = self.p.cursor()
            if r != row or not col <= c <= col + size:
                return {"pressed": n}
            self.key(name=name)
        return {"pressed": times}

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
