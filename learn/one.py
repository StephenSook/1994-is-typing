"""One copy of a program: look, press, fill, end. Every key goes through one gate, the Rust function that knows what the screen calls it.

Rules of general use only. No name of a program, no word of one, no place on one screen stands here.
What is written down is private to the shop. Only `share.py` decides what may go out.
"""
import json, os, pathlib, re, subprocess, threading, time

import ask
from box import REPO, Gone, Hands

BRAIN = REPO / "target" / "debug" / "learn"
SCREENS = os.environ.get("LEARN_SCREENS") == "1"  # whole screens can hold old records: only for work on the learner, only outside the repo
LAST_KEYS = ["Enter", "PageDown", "F10", "F2", "CtrlEnd", "CtrlW", "Esc"]  # some programs write a line when it is left


MUST_READ = "a person must read this question: "


class Danger(Exception):
    """The screen calls this key delete, post, close, purge, print or format. It was not pressed. `asked`: the question behind it."""

    def __init__(self, why, asked=""):
        super().__init__(why)
        self.asked = asked


class Stuck(Exception):
    """The learner cannot go on in this copy."""


class Ended(Stuck):
    """The form is over. This place belongs to the screen after it, and nothing was sent there."""


class Unproven(Stuck):
    """Nobody can tell that this place is a box of the form. Nothing was sent, or only the first letter."""


class NotLearned(Exception):
    """The whole attempt ends here, with a reason that a person can read."""

    def __init__(self, why, open=None):
        super().__init__(why)
        self.open = open or []


class Asked(Stuck):
    """The screen asks something that is not harmless by its own words. A person has to read all of it and answer."""

    def __init__(self, text, answers):
        super().__init__(MUST_READ + text)
        self.open = ask.question("program", answers, ["how to go on after this question"], words=text)


class Brain:
    """The Rust side. One process for each copy, so that copies run at the same time.

    A question and its answer are one step under a lock, and the answer must carry the number of the question. An answer
    decides whether a record counts as found, so an answer to somebody else's question must never pass.
    """

    def __init__(self):
        self.p = subprocess.Popen([BRAIN], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.lock, self.last = threading.Lock(), 0

    def __call__(self, op, **more):
        with self.lock:
            self.last += 1
            self.p.stdin.write(json.dumps({"id": self.last, "op": op, **more}, default=str) + "\n")
            self.p.stdin.flush()
            line = self.p.stdout.readline()
            if not line:
                raise RuntimeError(f"the Rust side ended at {op}")
            reply = json.loads(line)
            if reply.get("id") != self.last:
                self.p.kill()  # nothing that it says can be believed any more
                raise RuntimeError(f"{op}: this is the answer to another question")
        got = reply["got"]
        if isinstance(got, dict) and "error" in got:
            raise RuntimeError(f"{op}: {got['error']}")
        return got

    def close(self):
        self.p.stdin.close()
        self.p.wait(10)


BOX = re.compile(r"\{([a-z0-9]+(?:-[a-z0-9]+)*)\}")


def placeholders(where, steps, texts):
    """A text that a person gave can be a password. From here on only its place in the row of keys is known: ={start-1}.

    ={last-name} on the way to a saved record is no text of a person. It stands for what the record holds in the box last-name."""
    got = []
    for n, step in enumerate(steps, 1):
        if step.startswith("=") and not (where == "show" and BOX.fullmatch(step[1:])):
            if not step[1:]:
                raise NotLearned(f"key {n} of {where} is an empty text")
            texts[f"{where}-{n}"] = step[1:]
            step = f"={{{where}-{n}}}"
        got.append(step)
    return got


def real_text(text, texts):
    name = BOX.fullmatch(text)
    if not name:
        return text
    if not texts.get(name[1]):
        raise Stuck(f"the map needs the text {text}, and nobody gave it")
    return texts[name[1]]


bare = lambda t: re.sub(r"[\W_]", "", t).upper()
cells = lambda f: bytes.fromhex(f["cells"])


def moved(a, b, idle=()):
    """How many cells and lines differ."""
    at = [i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y and i not in idle]
    return len(at), len({i // 80 for i in at})


class Copy:
    way, opened = (), ()  # the screens before the form opened, and the form as it opened
    had, mark, wrote = (), 0, False  # boxes begun, files changed when the last one began, and whether a file changed since then
    values = {}  # the record that this copy looks for
    answering = moved_on = False

    def __init__(self, setup, out):
        self.s, self.out, self.brain, self.idle, self.keys, self.t0, self.typed = setup, out, Brain(), set(setup.idle), [], time.time(), []
        self.form, self.ours, self.clock, self.split, self.path = None, {}, [], 0, 0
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

    def around(self):
        """What the gate has to know besides the screen: the form, our own values that still stand in it, the clock, what a person said."""
        ours = [list(at) for at, shown in self.ours.items() if self.raw(at) == shown]
        return dict(before=self.form, ours=ours, moving=sorted(self.idle), told=self.s.told)

    def raw(self, at):
        r, c, n = at
        return cells(self.f)[r * 80 + c : r * 80 + c + n]

    def look(self, before=None):
        around = self.around()
        return self.brain("look", frame=self.f, table=self.s.table, around={**around, "before": before or around["before"]})

    def new_words(self, before):
        """The longest words that were not on the screen before: what a map waits for. No digits, nothing that we typed, and no value of
        a record: those are not there the next time."""
        now, old = self.look()["lines"], self.brain("look", frame=before, table=self.s.table)["lines"]
        found = []
        for a, b in zip(now, old):
            for piece in (p.strip() for p in re.split(r"[\u2500-\u259f|]| {2,}", a)):
                if len(re.findall(r"[^\W\d_]", piece)) >= 5 and not re.search(r"\d", piece) and (before is self.f or piece not in b) and not self.has_typed(piece):
                    found.append(piece)
        hides = self.brain("old", folder=self.s.home, table=self.s.table, texts=found)["old"]
        return max((f for f, h in zip(found, hides) if not h), key=len, default=None)

    def has_typed(self, piece):
        return any(bare(v) in bare(piece) or bare(piece) in bare(v) for v in self.typed if len(bare(v)) > 2)

    def asked_words(self, q):
        """The words of a question as they stand on the screen, without the part before a wide gap. What we typed is no part of it."""
        line = self.look()["lines"][q["row"]]
        left = re.split(r"[(\[<]\s*[^\W\d_]\s*/", line)[0].rstrip()
        words = re.split(r"[\u2500-\u259f|]| {2,}", left)[-1].strip()
        ours = [re.escape(v) for v in sorted(self.typed, key=len, reverse=True) if len(v) > 1]
        words = max(re.split("|".join(ours), words, flags=re.I), key=len).strip() if ours else words
        if not words:
            raise NotLearned("the program asks something, and only our own value stands in the question")
        return words

    # ---- press ----
    def _gate(self, press, name, text=None):
        """The one gate. Says what else it wants to see before it can tell, or None. Everything else that is not yes stops here."""
        form = dict(way=list(self.way), opened=list(self.opened), had=[list(b) for b in self.had[:-1]], wrote=self.wrote)
        got = self.brain("may", frame=self.f, table=self.s.table, press=press, around=self.around(), form=form, text=text)
        self.clock = got["idle"]
        no = got["refused"]
        if not no or no["kind"] in ("walk", "nothing"):
            return no and no["kind"]
        self.note("not pressed", key=name, kind=no["kind"])
        if no["kind"] == "danger":
            raise Danger(f"{name} is called {no['why']!r}", no["why"].partition(MUST_READ)[2])
        raise (Ended if no["kind"] == "ended" else Unproven)(f"{name} stays out: {no['why']}")

    def _send(self, may, do, **more):
        """A key goes in only on the screen that the gate looked at. When the program drew something in between, the gate looks again."""
        moving = set()
        for turn in range(9):
            may()
            if not self.opened and (not self.way or self.way[-1] is not self.f):
                self.way = [*self.way, self.f]
            self.sent_on = self.f
            got = self.hands(do, seen=self.f.get("print"), **more)
            if not got.get("moved"):
                return got
            before = self.f
            self.still()
            if turn >= 3 and before["rows"] == self.f["rows"]:  # nobody pressed a key, so this moves by itself
                moving |= {i for i, (a, b) in enumerate(zip(cells(before), cells(self.f))) if a != b}
                self.f = self.hands("still", ignore=sorted(self.idle | moving), quiet=0.1)
                if "picture" in self.f:
                    self.still()
        raise Stuck("the screen does not stand still, so no key can be sent to what we saw")

    def press(self, name, quiet=0.1):
        if self.answering:
            self.steps.append((name, self.f))
        self._send(lambda: self._gate({"key": name}, name), "key", name=name)
        self.keys.append(name)
        self.note("key", key=name)
        return self.still(quiet)

    def command(self, letter, quiet=0.1, name=None):
        """One letter as an answer or a choice of a menu. `name` stands for it in every record when a person gave it."""
        if self.answering:
            self.steps.append((f"={letter}", self.f))
        self._send(lambda: self._gate({"command": letter}, name or letter), "key", byte=self.s.byte(letter))
        self.keys.append(f"={name or letter}")
        self.note("answer", letter=name or letter)
        return self.still(quiet)

    def begin(self, at):
        """The next box. Did a file change since the last one began? That is how a form looks that is over."""
        self.wrote, self.mark, self.had = self.changed(), self.f["changes"], [*self.had, at]

    def changed(self):
        return bool(self.had) and self.f["changes"] > self.mark

    def prove(self, at, letter="x", given=False):
        """Stops when this place is no proven box of the form. Words in it can be a value or the line of a menu, and only the cursor
        can tell: it walks inside a value."""
        text = dict(at=list(at), given=given)
        if self._gate({"typed": letter}, "a text", text) != "walk":
            return
        seen = [self.f]
        for k in ("Right", "Left"):
            seen.append(self.press(k))
            row, col = self.f["cursor"]
            if row != at[0] or not at[1] <= col < at[1] + at[2]:
                break
        if len(seen) < 3 or self._gate({"typed": letter}, "a text", dict(text, walked=seen)):
            raise Unproven("a text stays out: the cursor does not walk inside this place, so it is no box for text")

    def type(self, at, text, ours=True, given=False):
        """The first letter alone, then a look, then the rest. Each step asks the gate."""
        self.note("typed", at=list(at), **({"value": text} if ours else {"value": "not written down"}))
        self.typed.append(text)
        raw = [self.s.byte(c) for c in text]
        got = self._send(lambda: self.prove(at, text[0], given), "type", letters=raw[:1], box=list(at), ignore=[])
        before = self.sent_on
        self.still()
        typed, silent, last = got["typed"], list(got["silent"]), got.get("last", "")
        looks = 0
        while 0 < typed < len(text):
            try:
                nothing = self._gate({"typed": text[0]}, "the rest of a text", dict(at=list(at), given=given, first=[before, text[0]]))
            except Unproven:
                # A program that still draws moves the cursor away for a moment. Only a person's own text waits for it to come back.
                looks += 1
                if not given or looks > 3:
                    raise
                self.still(self.s.quiet)
                continue
            if nothing:
                break
            got = self.hands("type", letters=raw[typed:], box=list(at), seen=self.f.get("print"), ignore=self.clock)
            self.still()
            if got.get("moved"):
                looks += 1
                if looks > 6:
                    raise Stuck("the screen does not stand still, so no text can be sent to what we saw")
                continue
            silent += [typed + n for n in got["silent"]]
            typed, last = typed + got["typed"], got.get("last", "")
            if not given:
                break
            looks += 1
            if looks > 6:
                break
        self.ours[tuple(at)] = self.raw(at)
        return dict(typed=typed, silent=silent, last=last)  # `last`: what stood in the box right before its last letter

    def go(self, steps):
        """Keys that a person gave: a name, or =text. The real text of a placeholder is known only here."""
        for step in steps:
            if self.moved_on and step == "Enter":
                self.moved_on = False  # the value filled its box, and the program went on by itself
                continue
            self.moved_on = False
            text = real_text(step[1:], {**self.values, **self.s.texts}) if step.startswith("=") else None
            self.on_the_way(text)
            self.steps.append((step, self.f))
            if text is None:
                self.press(step, quiet=self.s.quiet)
            elif len(text) == 1 and step[2:-1] not in self.values:
                self.command(text, quiet=self.s.quiet, name=step[1:])
            else:
                here = self.look()["here"]
                at = here or [*self.f["cursor"], 79 - self.f["cursor"][1]]
                for _ in range(4):  # a program that still draws its first screen loses the first keys
                    if 0 not in self.type(at, text, ours=False, given=True)["silent"]:
                        break
                self.still(self.s.quiet)
                row, col = self.f["cursor"]
                self.moved_on = step[2:-1] in self.values and not (row == at[0] and at[1] <= col <= at[1] + at[2])

    def on_the_way(self, next=None):
        """A question that nobody named in the row of keys. A person answered it by its words, so that answer goes in, and into the map.
        When the next key of the person is this answer, that key does it."""
        for _ in range(4):
            self.form = self.way[-1] if self.way and self.way[-1]["rows"] == self.f["rows"] else None  # a row of answers is what was not there before
            try:
                now = self.look()
                asks = now["asks"]
                said = asks and asks["active"] and asks["judged"] == "unknown" and self.told(asks)
                if not said or said == next:
                    return
                self.answering = True
                self.choose(asks, now["answers"]) if now["answers"] else self.answer(asks)
                self.still(self.s.quiet)
            finally:
                self.answering, self.form = False, None

    def first_screen(self):
        """A program that still loads shows nothing, and an empty screen stands still too. It loses the keys that come too early."""
        self.still(quiet=1.0, limit=10)
        for _ in range(20):
            if sum(b not in (0, 32) for b in cells(self.f)) > 60:
                break
            self.still(quiet=0.5)

    def open(self):
        """Wait for the first screen, then the person's keys to the form."""
        self.first_screen()
        self.go(self.s.start)
        self.split = len(self.steps)  # the first screen of the menu, for the map
        self.go(self.s.menu)
        self.on_the_way()
        self.path = len(self.steps)
        self.steps.append((None, self.f))
        self.opened = [self.f]

    def add(self):
        """A form that only shows records offers a key for a new one, like INS-insert. Press it."""
        offers = [k for k in self.look()["keys"] if k["role"] == "add"]
        if offers:
            self.steps[-1:] = [(offers[0]["key"], self.f)]
            self.opened = ()  # what we saw until now was not the empty form
            self.press(offers[0]["key"], quiet=self.s.quiet)
            self.steps.append((None, self.f))
            self.opened = [self.f]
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
        """Empty the box. Backspace first, because it never leaves a box. Home and End can jump away in a list, and Delete there takes a
        record away. So every key needs the proof that this is a box, and it stays in the box."""
        for how in ([("Backspace", at[2])], [("Home", 1), ("Delete", at[2])], [("End", 1), ("Backspace", at[2])]):
            try:
                for k, times in how:
                    self.prove(at)
                    self._send(lambda: self._gate({"key": k}, k), "wipe", name=k, times=times, box=list(at))
                    self.still(0.02)
                    if self.look()["here"] != list(at):
                        return
            except Danger:
                continue
            self.still()
            if self.look()["here"] != list(at) or not re.search(r"[1-9A-Za-z]", self.content(at)):
                return

    def where(self, before, form, seen):
        """What stands on the screen now: a box, a question, a row of answers, a window, or nothing we know."""
        now = self.look(before=form)
        if now["asks"] and now["asks"]["active"] and now["asks"]["yes"]:
            return "question", now
        if now["answers"]:
            return "answers", now
        n, lines = moved(self.f, before, self.idle)
        if self.look(before=before)["window"]:
            return "window", now
        if now["here"]:
            return "box", now
        return ("window" if n >= 60 and lines >= 3 else "other"), now

    def told(self, asks):
        """What a person said to exactly this question, all its lines."""
        return next((t["answer"] for t in self.s.told if t["question"] == asks["text"]), None)

    def answer(self, asks):
        """One letter for a question. The gate decides again when the key is pressed. Unknown stops the copy: No can be as wrong as Yes."""
        letter = self.told(asks) if asks["judged"] == "unknown" else asks["yes"] if asks["judged"] == "harmless" and not asks["more"] else asks["no"]
        if letter is None:
            raise Asked(asks["text"], [asks["yes"], asks["no"]])
        if len(letter) != 1:
            raise Stuck("this question wants one letter, and the answer that a person gave is longer")
        before = self.f
        self.command(letter)
        if moved(before, self.f, self.idle)[0] < 3:
            self.press("Enter")
        return letter

    def choose(self, asks, answers):
        """Go to one word in a row of answers and press Enter: the word that a person named, or the one that means save."""
        want = self.told(asks) or next(a["word"].strip() for a in answers if a["role"] == "save")
        for _ in range(8):
            now = next((i for i, a in enumerate(answers) if a["here"]), 0)
            goal = next((i for i, a in enumerate(answers) if a["word"].strip() == want), None)
            if goal is None:
                raise Stuck("the answer that a person gave does not stand in the row")
            if now == goal:
                asks = self.look()["asks"]
                if asks and asks["judged"] == "unknown" and self.told(asks) != want:
                    raise Asked(asks["text"], [a["word"].strip() for a in answers])
                self.press("Enter")
                return want
            self.press("Right" if goal > now else "Left")
            answers = self.look()["answers"]
            if not answers:
                raise Stuck("the row of answers went away")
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
