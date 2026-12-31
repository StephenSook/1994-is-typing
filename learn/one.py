"""One copy of a program: look, press, fill, end. Every key goes through one gate, the Rust function that knows what the screen calls it.

Rules of general use only. No name of a program, no word of one, no place on one screen stands here.
What is written down: our own values, labels, and for a value of an old record only its kind and length.
"""
import json, os, pathlib, re, subprocess, time

from box import REPO, Gone, Hands

BRAIN = REPO / "target" / "debug" / "learn"
SCREENS = os.environ.get("LEARN_SCREENS") == "1"  # whole screens can hold old records: only for work on the learner, only outside the repo
LAST_KEYS = ["Enter", "PageDown", "F10", "F2", "CtrlEnd", "CtrlW"]


class Danger(Exception):
    """The screen calls this key delete, post, close, purge, print or format. It was not pressed."""


class Stuck(Exception):
    """The learner cannot go on in this copy."""


class Asked(Stuck):
    """The screen asks something that we have no words for. A person has to answer."""

    def __init__(self, words, answers):
        super().__init__(f"the program asks something we have no words for: {words}")
        self.open = dict(about="a question of the program", question=words, answers=answers, settles=["how to go on after this question"])


class Brain:
    """The Rust side. One process for each copy, so that copies run at the same time."""

    def __init__(self):
        self.p = subprocess.Popen([BRAIN], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def __call__(self, op, **more):
        self.p.stdin.write(json.dumps({"op": op, **more}, default=str) + "\n")
        self.p.stdin.flush()
        line = self.p.stdout.readline()
        if not line:
            raise RuntimeError(f"the Rust side ended at {op}")
        got = json.loads(line)
        if isinstance(got, dict) and "error" in got:
            raise RuntimeError(f"{op}: {got['error']}")
        return got

    def close(self):
        self.p.stdin.close()
        self.p.wait(10)


bare = lambda t: re.sub(r"[\W_]", "", t).upper()
cells = lambda f: bytes.fromhex(f["cells"])


def moved(a, b, idle=()):
    """How many cells and lines differ."""
    at = [i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y and i not in idle]
    return len(at), len({i // 80 for i in at})


class Copy:
    def __init__(self, setup, out):
        self.s, self.out, self.brain, self.idle, self.keys, self.t0 = setup, out, Brain(), set(setup.idle), [], time.time()
        self.hands = Hands(setup.folder, out)
        self.steps = []  # (press, frame before it): how the map gets its words to wait for
        self.trail = open(out / "trail.jsonl", "w", encoding="utf8")
        self.hands("start", lines=setup.lines, letters=setup.number, conf=setup.conf)
        self.f = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.hands.close()
        self.brain.close()
        self.trail.close()

    def note(self, what, **more):
        self.trail.write(json.dumps({"t": round(time.time() - self.t0, 2), "what": what, **more}, ensure_ascii=False) + "\n")
        self.trail.flush()

    # ---- look ----
    def still(self, quiet=0.1, limit=6.0):
        for _ in range(12):
            f = self.hands("still", ignore=sorted(self.idle), quiet=quiet, limit=limit)
            if "picture" not in f:
                break
        else:
            raise Stuck("a picture stays on the screen, and we read only text")
        self.f = f
        if SCREENS:
            with open(self.out / "screens.txt", "a", encoding="utf8") as s:
                rows = self.brain("look", frame=f, table=self.s.table)["lines"]
                s.write(f"[{time.time() - self.t0:.1f}] cursor {f['cursor']}\n" + "\n".join(f"{n:2d}|{x.rstrip()}" for n, x in enumerate(rows) if x.strip()) + "\n")
        return f

    def look(self, before=None):
        return self.brain("look", frame=self.f, table=self.s.table, before=before)

    # ---- press ----
    def _gate(self, press, name):
        why = self.brain("may", frame=self.f, table=self.s.table, press=press)["refused"]
        if why:
            self.note("not pressed", key=name)
            raise Danger(f"{name} is called {why!r}")

    def press(self, name, quiet=0.1):
        self._gate({"key": name}, name)
        self.keys.append(name)
        self.note("key", key=name)
        self.hands("key", name=name)
        return self.still(quiet)

    def command(self, letter, quiet=0.1):
        """One letter as an answer or a choice of a menu."""
        self._gate({"command": letter}, letter)
        self.keys.append(f"={letter}")
        self.note("answer", letter=letter)
        self.hands("key", byte=self.s.byte(letter))
        return self.still(quiet)

    def type(self, at, text, ours=True):
        self._gate({"typed": text[0]}, "a letter")
        self.note("typed", at=at, **({"value": text} if ours else {"letters": len(text)}))
        got = self.hands("type", letters=[self.s.byte(c) for c in text], box=at)
        self.still()
        return got

    def go(self, steps):
        """Keys that a person gave: a name, or =text."""
        for step in steps:
            self.steps.append((step, self.f))
            if not step.startswith("="):
                self.press(step, quiet=self.s.quiet)
            elif len(step) == 2:
                self.command(step[1], quiet=self.s.quiet)
            else:
                here = self.look()["here"]
                at = here or [*self.f["cursor"], 79 - self.f["cursor"][1]]
                left = step[1:]
                for _ in range(4):  # a program that still draws its first screen loses the first keys
                    lost = self.type(at, left[0], ours=False)["silent"]
                    if not lost:
                        break
                if left[1:]:
                    self.type(at, left[1:], ours=False)
                self.still(self.s.quiet)

    def open(self):
        """Wait for the first screen, then the person's keys to the form."""
        self.still(quiet=1.0, limit=10)
        for _ in range(20):
            if sum(b not in (0, 32) for b in cells(self.f)) > 60:
                break
            self.still(quiet=0.5)
        self.go(self.s.start + self.s.menu)
        self.steps.append((None, self.f))

    def add(self):
        """A form that only shows records offers a key for a new one, like INS-insert. Press it."""
        offers = [k for k in self.look()["keys"] if k["role"] == "add"]
        if offers:
            self.steps[-1:] = [(offers[0]["key"], self.f)]
            self.press(offers[0]["key"], quiet=self.s.quiet)
            self.steps.append((None, self.f))
            return offers[0]["key"]

    def watch(self, seconds=2.4):
        """Cells that move while no key is pressed: a clock."""
        first, idle = self.f, set()
        for _ in range(int(seconds / 0.4)):
            time.sleep(0.4)
            now = self.hands("still", quiet=0.05)
            idle |= {i for i, (a, b) in enumerate(zip(cells(first), cells(now))) if a != b}
        self.idle |= idle
        return sorted(idle)

    # ---- boxes ----
    def content(self, at):
        r, c, n = at
        line = self.look()["lines"][r][c : c + n]
        raw = cells(self.f)[r * 80 + c : r * 80 + c + n]
        return "".join(" " if b < 32 or 176 <= b <= 223 or b == 255 else ch for ch, b in zip(line, raw))

    def clear(self, at):
        """Empty the box. Backspace first, because it never leaves a box. Home and End can jump away in a list."""
        for how in (["Backspace"] * at[2], ["Home"] + ["Delete"] * at[2], ["End"] + ["Backspace"] * at[2]):
            try:
                for k in how:
                    self._gate({"key": k}, k)
                    self.hands("key", name=k)
                    if k in ("Home", "End") and self.still(0.02)["cursor"][0] != at[0]:
                        return
            except Danger:
                continue
            self.still()
            if self.look()["here"] != at or not re.search(r"[1-9A-Za-z]", self.content(at)):
                return

    def where(self, before, form, seen):
        """What stands on the screen now: a box, a question, a row of answers, a window, or nothing we know."""
        now = self.look(before=form)
        if now["asks"] and now["asks"]["active"]:
            return "question", now
        if now["answers"]:
            return "answers", now
        n, lines = moved(self.f, before, self.idle)
        if self.brain("look", frame=self.f, table=self.s.table, before=before)["window"]:
            return "window", now
        if now["here"]:
            return "box", now
        return ("window" if n >= 60 and lines >= 3 else "other"), now

    def answer(self, asks, yes):
        """Yes or no to a question. Never yes to a danger: the gate refuses it.

        A question we have no words for stops the copy: No can be as wrong as Yes. Only a person's answer settles it.
        """
        before = self.f
        told = self.s.told.get(asks["words"])
        if asks["judged"] == "unknown" and not asks["more"]:
            if told is None:
                raise Asked(asks["words"], [asks["yes"], asks["no"]])
            self._gate({"told": told}, told)
            self.keys.append(f"={told}")
            self.note("answer", letter=told, told=True)
            self.hands("key", byte=self.s.byte(told))
            self.still()
            return
        self.command(asks["yes"] if yes else asks["no"])
        if moved(before, self.f, self.idle)[0] < 3:
            self.press("Enter")

    def choose(self, answers, role="save"):
        """Go to the word with this meaning in a row of answers and press Enter."""
        keys = []
        for _ in range(8):
            now = next((i for i, a in enumerate(answers) if a["here"]), 0)
            want = next(i for i, a in enumerate(answers) if a["role"] == role)
            if now == want:
                self._gate({"choose": answers[want]["at"]}, answers[want]["word"])
                self.press("Enter")
                return keys + ["Enter"]
            k = "Right" if want > now else "Left"
            self.press(k)
            keys.append(k)
            again = self.look(before=self.form)["answers"]
            if not again:
                raise Stuck("the row of answers went away")
            answers = again
        raise Stuck("the row of answers does not move")

    # ---- files ----
    def keep(self, name="after"):
        got = self.hands.keep(name)
        self.note("files", changes=got["changes"][-40:], keys=got["keys"])
        return got

    def leave(self, steps):
        for k in steps:
            self.press(k)
        time.sleep(0.3)
        self.still(0.3)
