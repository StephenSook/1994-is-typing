"""Small test driver for a DOS program inside DOSBox Staging 0.83.1.

It runs inside the container, next to the emulator, and talks to it only
through the emulator's own web address on 127.0.0.1:8086. It never touches the
program: it reads the text screen and puts keys into the old keyboard ring.
"""
import base64, http.client, os, re, shutil, stat, subprocess, time

PORT = 8086
TABLES = "/opt/dosbox/resources/"
MODE, COLS, PAGE_AT, CURSORS, PAGE = 0x449, 0x44A, 0x44E, 0x450, 0x462
RING, LIMITS, ROWS = 0x41A, 0x480, 0x484

# Letters the way a real US keyboard sends them: scan code for each character.
_ROWS = {0x02: "1234567890-=", 0x10: "qwertyuiop[]", 0x1E: "asdfghjkl;'`", 0x2B: "\\zxcvbnm,./"}
_SHIFT = dict(zip('!@#$%^&*()_+{}:"~|<>?', "1234567890-=[];'`\\,./"))
SCAN = {c: first + i for first, row in _ROWS.items() for i, c in enumerate(row)}
SCAN[" "] = 0x39
NAMED = {
    "Enter": (0x1C, 13), "Esc": (0x01, 27), "Tab": (0x0F, 9), "BackTab": (0x0F, 0), "Backspace": (0x0E, 8),
    "Insert": (0x52, 0), "Delete": (0x53, 0), "Home": (0x47, 0), "End": (0x4F, 0), "PageUp": (0x49, 0),
    "PageDown": (0x51, 0), "Up": (0x48, 0), "Down": (0x50, 0), "Left": (0x4B, 0), "Right": (0x4D, 0),
    "CtrlW": (0x11, 23), "CtrlEnter": (0x1C, 10), "CtrlEnd": (0x75, 0), "AltX": (0x2D, 0),
    **{f"F{n}": (0x3A + n, 0) for n in range(1, 11)},
}


class RingFull(Exception):
    pass


class WrongMode(Exception):
    pass


class NotInBox(Exception):
    pass


class UnsafeFolder(Exception):
    pass


def only_plain_files(folder):
    """Refuse a program folder that holds anything but normal files and folders (no links, no devices).

    A link inside a downloaded folder could make the copy, or the old program, reach a file outside it.
    """
    def look(path):
        kind = os.lstat(path).st_mode
        if stat.S_ISDIR(kind):
            for name in sorted(os.listdir(path)):
                look(os.path.join(path, name))
        elif not stat.S_ISREG(kind):
            raise UnsafeFolder(f"not a normal file: {os.path.relpath(path, folder)}")

    if not stat.S_ISDIR(os.lstat(folder).st_mode):
        raise UnsafeFolder("the program folder itself is not a normal folder")
    look(folder)


def table(number):
    """The 256 letters of one table, from the emulator's own files. cp860 = 860."""
    for folder in ("mapping-unicode.org", "mapping-freedos.org", "mapping-wikipedia.org"):
        path = f"{TABLES}{folder}/CP_{number}.TXT"
        if os.path.exists(path):
            got = [chr(i) for i in range(256)]
            for line in open(path, encoding="utf8", errors="replace"):
                m = re.match(r"0x([0-9a-f]{2})\s+0x([0-9a-f]{4})", line, re.I)
                if m:
                    got[int(m[1], 16)] = chr(int(m[2], 16))
            return got
    raise SystemExit(f"no table {number}")


def scan_of(ch, way="scan_code"):
    """The three ways to send a letter. A letter above 126 has no key of its own on a US keyboard, so it goes with 0."""
    if way == "space_scan_code":
        return 0x39
    if way == "zero_scan_code" or ord(ch) > 126:
        return 0
    return SCAN.get(_SHIFT.get(ch, ch.lower()), 0)


class Old:
    running = []  # so a test that breaks can never leave an emulator behind that answers for the next one

    def __init__(self, folder, start, letters=437, conf=None, work="/tmp/c", log="/tmp/dosbox.log", keep=False, lock=True, helper=None):
        """Copy `folder` to a new place, start the emulator on the copy and run `start`.

        `lock` is only ever False in the test that shows what the lock does.
        `helper` is the folder with our own PRNCATCH.COM. It goes on drive X, read-only (the emulator uses Y and Z itself), so the shop's folder
        holds nothing of ours.
        """
        self.work, self.letters = work, table(letters)
        try:
            self.read(MODE, 1)
        except OSError:
            pass
        else:
            raise SystemExit("another emulator already answers on this port")
        if not keep:
            only_plain_files(folder)
            shutil.rmtree(work, ignore_errors=True)
            shutil.copytree(folder, work, ignore=shutil.ignore_patterns(".gitkeep"))
        subprocess.run(["chmod", "-R", "u+w", work], check=True)
        sets = {"webserver_enabled": "on", "startup_verbosity": "quiet", "nosound": "on", "cpu_cycles": "20000", **(conf or {})}
        args = ["dosbox", "--noprimaryconf", "--nolocalconf"]
        for k, v in sets.items():
            args += ["--set", f"{k}={v}"]
        # After the one mount, and before any old program runs: no more mounts and no config changes.
        locked = ["config -securemode"] if lock else []
        ours = [f"mount x {helper} -ro"] if helper else []
        catch = ["x:\\prncatch"] if helper else []
        for line in [f"mount c {work}", *ours, "c:", *locked, *catch, *start]:
            args += ["-c", line]
        env = {**os.environ, "SDL_VIDEODRIVER": os.environ.get("SDL_VIDEODRIVER", "dummy")}
        self.log = log
        self.t0 = time.time()
        self.proc = subprocess.Popen(["timeout", "-k", "2", "900", *args], stdout=open(log, "wb"), stderr=subprocess.STDOUT, env=env)
        Old.running.append(self)
        for _ in range(100):
            try:
                self.read(MODE, 1)
                return
            except OSError:
                time.sleep(0.1)
        raise SystemExit("the emulator did not answer: " + open(log, errors="replace").read()[-400:])

    # ---- memory ----
    def _call(self, method, path, body=None, headers=None):
        # A new connection for each call: 1.3 ms. On a kept connection the emulator sends its answer in two
        # pieces and the second one waits 42 ms for our side to say it got the first.
        web = http.client.HTTPConnection("127.0.0.1", PORT, timeout=8)
        try:
            web.request(method, path, body, {"Connection": "close", **(headers or {})})
            r = web.getresponse()
            return r.status, r.read()
        except http.client.HTTPException as e:
            raise OSError(str(e)) from e
        finally:
            web.close()

    def read(self, at, size):
        status, body = self._call("GET", f"/api/v1/memory/{at}/{size}")
        if status != 200 or len(body) != size:
            raise OSError(f"read {status} {body[:80]}")
        return body

    def write(self, at, data, only_if=None):
        """Returns the web answer: 200 written, 412 the memory was not what we expected."""
        h = {"Content-Type": "application/octet-stream"}
        if only_if is not None:
            h["If-Match"] = base64.b64encode(only_if).decode()
        return self._call("PUT", f"/api/v1/memory/{at}", bytes(data), h)[0]

    # ---- keys ----
    def ring(self):
        lo, hi = (int.from_bytes(self.read(LIMITS, 4)[i : i + 2], "little") for i in (0, 2))
        raw = self.read(RING, 4 + hi - lo) if lo == 0x1E else None
        if raw is None or (hi - lo) % 2 or hi <= lo:
            raise WrongMode(f"the keyboard ring sits at {lo:#x}..{hi:#x}, not next to its head and tail")
        head, tail = int.from_bytes(raw[:2], "little"), int.from_bytes(raw[2:4], "little")
        return lo, hi, head, tail, raw

    def push(self, codes):
        """Put (scan, letter) pairs at the tail in ONE write, only if the ring did not change since we read it.

        Returns how many times the emulator said 412 (somebody moved the ring) before it went in.
        """
        refused = 0
        while True:
            lo, hi, head, tail, raw = self.ring()
            size = (hi - lo) // 2
            waiting = ((tail - head) % (hi - lo)) // 2
            if waiting + len(codes) > min(size - 1, 14):  # one place always stays empty
                raise RingFull(f"{waiting} keys wait, no room for {len(codes)}")
            new = bytearray(raw)
            for scan, letter in codes:
                new[4 + tail - lo : 6 + tail - lo] = bytes([letter, scan])
                tail = lo if tail + 2 >= hi else tail + 2
            new[2:4] = tail.to_bytes(2, "little")
            if self.write(RING, new, only_if=raw) == 200:
                return refused
            refused += 1

    def drained(self, limit=3.0):
        end = time.time() + limit
        while time.time() < end:
            raw = self.read(RING, 4)
            if raw[:2] == raw[2:]:
                return True
            time.sleep(0.004)
        return False

    def press(self, *names, wait=0.12):
        for n in names:
            self.push([NAMED[n]])
            self.drained()
            time.sleep(wait)

    def type(self, text, way="scan_code", gap=0.0, wait=0.05):
        for ch in text:
            self.push([(scan_of(ch, way), self.letters.index(ch))])
            if not self.drained():
                raise RingFull(f"the program does not take keys, stopped at {ch!r}")
            time.sleep(gap)
        time.sleep(wait)

    def cursor(self):
        """Row and column on page 0. All the programs we tried stay on page 0."""
        col, row = self.read(CURSORS, 2)
        return row, col

    def cursor_in(self, at, limit=4.0):
        """Wait until the cursor stands inside the box `at` (row, column, length), twice in a row."""
        row, col, size = at
        end, seen = time.time() + limit, 0
        while time.time() < end:
            r, c = self.cursor()
            seen = seen + 1 if r == row and col <= c < col + size else 0
            if seen == 2:
                return True
            time.sleep(0.03)
        return False

    def fill(self, at, text, way="scan_code", enter=True):
        """Type `text` into the box `at` and leave the box. Three rules, each learned from a mistake:

        1. Look where the cursor is first. A key the program took is not a key the box took.
        2. After each letter wait until the cursor moves, or the letter was refused.
        3. Press Enter only if the cursor is still in the box. A full box moves on by itself.
        """
        if not self.cursor_in(at):
            raise NotInBox(f"the cursor is at {self.cursor()}, the box is at {at}")
        for i, ch in enumerate(text):
            before = self.cursor()
            self.push([(scan_of(ch, way), self.letters.index(ch))])
            end = time.time() + 1.5
            while self.cursor() == before:
                if time.time() > end:
                    raise NotInBox(f"letter {i + 1} of {text!r} did not move the cursor from {before}")
                time.sleep(0.002)
        time.sleep(0.03)
        if enter and self.cursor_in(at, 0.12):
            self.press("Enter", wait=0.05)

    def box(self, at):
        row, col, size = at
        return self.text()[row].ljust(80)[col : col + size].rstrip()

    # ---- screen ----
    def frame(self):
        mode, cols, page = self.read(MODE, 1)[0], int.from_bytes(self.read(COLS, 2), "little"), self.read(PAGE, 1)[0]
        rows = (self.read(ROWS, 1)[0] or 24) + 1  # cards older than EGA leave a 0 there and always have 25 lines
        if mode not in (2, 3, 7):
            raise WrongMode(f"screen mode {mode} is not a text screen of 80 columns")
        if cols != 80 or rows not in (25, 43, 50):
            raise WrongMode(f"a screen of {rows} lines by {cols} columns is not one we read")
        start = int.from_bytes(self.read(PAGE_AT, 2), "little")
        raw = self.read((0xB0000 if mode == 7 else 0xB8000) + start, rows * cols * 2)
        col, row = self.read(CURSORS + 2 * page, 2)
        return {"mode": mode, "page": page, "rows": rows, "cols": cols, "cells": raw[::2], "colours": raw[1::2], "cursor": [row, col]}

    def text(self):
        f = self.frame()
        s = "".join(self.letters[b] if b >= 32 else " " for b in f["cells"])
        return [s[i : i + 80].rstrip() for i in range(0, len(s), 80)]

    def show(self, tag=""):
        print(f"--- {tag} cursor {self.frame()['cursor']}")
        for i, line in enumerate(self.text()):
            if line.strip("▓░ │║"):
                print(f"{i:2d}|{line}")

    def wait_for(self, words, limit=10.0):
        end = time.time() + limit
        while time.time() < end:
            try:
                if any(words in line for line in self.text()):
                    return True
            except (WrongMode, OSError):
                pass
            time.sleep(0.05)
        return False

    def stop(self):
        if self in Old.running:
            Old.running.remove(self)
        subprocess.run(["pkill", "-TERM", "-P", str(self.proc.pid)])
        try:
            self.proc.wait(8)
        except subprocess.TimeoutExpired:
            subprocess.run(["pkill", "-KILL", "-P", str(self.proc.pid)])
            self.proc.wait(5)
