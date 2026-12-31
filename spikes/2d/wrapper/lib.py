"""The thin wrapper: the old driver's few calls, on our emulator. It takes the place of the old lib.py.

learn4.py was made for an emulator in a browser. It imports learn.py, which imports find7.py, which imports `lib`.
Those three stay as they are, byte for byte. This file gives them what the old lib.py gave: Dos, key, settle, read,
evaluate (only for reading files) and close. It holds no rule about forms, boxes, saving or any one program.

What is the same: names of keys, no Shift, letters come in small, letters outside a to z and 0 to 9 are not sent,
the settle rule, the blank look of a full block. What is different, on purpose:
- The screen comes from the text memory and not from a picture. So there is no blinking cursor in it.
- A key goes into the keyboard ring of DOS. A program that reads the keyboard wires itself would not see it.
- Each look at the screen waits LOOK seconds, because a picture took time and the script was tuned with that.
- Each copy keeps its screens and its files in /out, so somebody else can check them. The script cannot see that.
"""
import base64, inspect, json, os, re, shutil, signal, sys, tempfile, time  # find7 and learn4 take these names from here

import old

S = "/nothing/"
LOOK = float(os.environ.get("LOOK", "0.02"))
STOP = 240  # seconds one copy may live. BEFORE.md
KEY = {k: k for k in "ENTER ESC TAB BS RIGHT LEFT DOWN UP PGUP PGDN INS DEL HOME END SPACE F1 F2 F3 F4 F5 F10".split()}
NAMES = dict(ENTER="Enter", ESC="Esc", TAB="Tab", BS="Backspace", RIGHT="Right", LEFT="Left", DOWN="Down", UP="Up", PGUP="PageUp",
             PGDN="PageDown", INS="Insert", DEL="Delete", HOME="Home", END="End", **{f"F{n}": f"F{n}" for n in (1, 2, 3, 4, 5, 10)})
SETTINGS = {}  # letter table -> settings for the emulator. run_wrapped.py fills it


class sync_playwright:
    """The script opens a browser with this. Here it only makes sure that no emulator is left behind."""

    def __enter__(self):
        return self

    def __exit__(self, *_):
        signal.alarm(0)
        for one in list(old.Old.running):
            one.stop()


def too_long(*_):
    raise TimeoutError(f"stopped after {STOP} s")


class Dos:
    def __init__(self, pw, files, cmds, cp="cp850", cycles=20000):
        who = inspect.currentframe().f_back.f_locals.get("a", ["", "", "", "", []])  # only to name the folder of proofs
        self.out = f"/out/copy-{'-'.join([str(who[3] or 'none'), *who[4]])}"
        shutil.rmtree(self.out, ignore_errors=True)
        os.makedirs(self.out)
        self.t0, self.lost, self.last = time.time(), 0, None
        self.log = open(f"{self.out}/screens.txt", "w", encoding="utf8")
        signal.signal(signal.SIGALRM, too_long)
        signal.alarm(STOP)
        start = tempfile.mkdtemp()
        for name, body in files.items():
            os.makedirs(os.path.dirname(f"{start}/{name}"), exist_ok=True)
            with open(f"{start}/{name}", "wb") as f:
                f.write(body)
        me = os.getpid()
        old.PORT = 8100 + me % 900
        conf = {"machine": "svga_s3", "webserver_port": str(old.PORT), "cpu_cycles": str(cycles), **SETTINGS.get(cp, {})}
        self.p = old.Old(start, cmds, int(cp[2:]), conf, work=f"/tmp/c{me}", log=f"/tmp/log{me}", helper="/opt/x")
        self.awake = time.time() - self.t0
        time.sleep(1.5)
        self.g = self.b = self

    def key(self, k, shift=False):
        k = str(k)
        self.note(f"key {k}")
        if k in NAMES:
            code = old.NAMED[NAMES[k]]
        elif k == "SPACE":
            code = (0x39, 32)
        elif re.fullmatch("[A-Za-z0-9]", k):
            code = (old.scan_of(k.lower()), ord(k.lower()))
        else:
            return  # the old driver had no key for it either
        try:
            self.p.push([code])
        except old.RingFull:  # a real keyboard beeps and forgets the key
            self.lost += 1
            self.note("lost, the keyboard ring is full")
        time.sleep(0.06)

    def type(self, text):
        for c in text:
            self.key("SPACE" if c == " " else c)

    def read(self):
        time.sleep(LOOK)
        try:
            f = self.p.frame()
            cells, colours = f["cells"][:2000], f["colours"][:2000]
        except old.WrongMode:
            cells, colours = b"?" * 2000, bytes(2000)
        self.cells = []
        for b, c in zip(cells, colours):
            if b in (0, 32, 255):
                self.cells.append((32, c >> 4 & 7, c & 15))
            elif b == 219:
                self.cells.append((32, c & 15, c >> 4 & 7))
            else:
                self.cells.append((b, c >> 4 & 7, c & 15))
        text = "".join(" " if b < 32 else self.p.letters[b] for b, _, _ in self.cells)
        lines = [text[i : i + 80] for i in range(0, 2000, 80)]
        self.bad, self.size = 0, (640, 400)
        if lines != self.last:
            self.last = lines
            self.note("screen\n" + "\n".join(f"{n:2d}|{x.rstrip()}" for n, x in enumerate(lines) if x.strip()))
        return lines

    def settle(self, n=10, d=0.12):
        p = None
        for _ in range(n):
            time.sleep(d)
            q = self.read()
            if q == p:
                return q
            p = q
        return p

    def note(self, text):
        self.log.write(f"[{time.time() - self.t0:6.2f}] {text}\n")
        self.log.flush()

    def evaluate(self, js, names):
        """The script reads the program's files with this, once, at its end."""
        assert "fsReadFile" in js
        self.keep("when-the-script-looked")
        got = {}
        for n in names if isinstance(names, list) else [names]:
            path = f"{self.p.work}/{n}"
            got[n] = base64.b64encode(open(path, "rb").read()).decode() if os.path.isfile(path) else ""
        return got if isinstance(names, list) else got[names]

    def keep(self, name):
        shutil.copytree(self.p.work, f"{self.out}/{name}", dirs_exist_ok=True)

    def close(self):
        self.p.stop()
        self.keep("after")


def folder(d, want=None):
    got = {}
    for r, _, names in os.walk(d):
        for f in names:
            path = os.path.join(r, f)
            n = os.path.relpath(path, d)
            if not want or want(n):
                with open(path, "rb") as h:
                    got[n] = h.read()
    return got
