"""One copy of a program: look, press, fill, end. Every key goes through one gate, the Rust function that knows what the screen calls it.

Rules of general use only. No name of a program, no word of one, no place on one screen stands here.
What is written down: our own values, labels, and for a value of an old record only its kind and length.
"""
import json, os, pathlib, re, subprocess, threading, time

from box import REPO, Gone, Hands

BRAIN = REPO / "target" / "debug" / "learn"
SCREENS = os.environ.get("LEARN_SCREENS") == "1"  # whole screens can hold old records: only for work on the learner, only outside the repo
LAST_KEYS = ["Enter", "PageDown", "F10", "F2", "CtrlEnd", "CtrlW"]


class Danger(Exception):
    """The screen calls this key delete, post, close, purge, print or format. It was not pressed."""


class Stuck(Exception):
    """The learner cannot go on in this copy."""


class NotLearned(Exception):
    """The whole attempt ends here, with a reason that a person can read."""

    def __init__(self, why, open=None):
        super().__init__(why)
        self.open = open or []


class Asked(Stuck):
    """The screen asks something that is not harmless by its own words. A person has to read all of it and answer."""

    def __init__(self, text, answers):
        super().__init__(f"a person must read this question: {text}")
        self.open = dict(about="a question of the program", question=text, answers=answers, settles=["how to go on after this question"])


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


def placeholders(where, steps, texts):
    """A text that a person gave can be a password. From here on only its place in the row of keys is known: ={start-1}."""
    got = []
    for n, step in enumerate(steps, 1):
        if step.startswith("="):
            if not step[1:]:
                raise NotLearned(f"key {n} of {where} is an empty text")
            texts[f"{where}-{n}"] = step[1:]
            step = f"={{{where}-{n}}}"
        got.append(step)
    return got


def real_text(text, texts):
    name = re.fullmatch(r"\{([a-z]+-\d+)\}", text)
    if not name:
        return text
    if name[1] not in texts:
        raise Stuck(f"the map needs the text {text}, and nobody gave it")
    return texts[name[1]]


bare = lambda t: re.sub(r"[\W_]", "", t).upper()
cells = lambda f: bytes.fromhex(f["cells"])


def moved(a, b, idle=()):
    """How many cells and lines differ."""
    at = [i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y and i not in idle]
    return len(at), len({i // 80 for i in at})


class Copy:
    def __init__(self, setup, out):
        self.s, self.out, self.brain, self.idle, self.keys, self.t0, self.typed = setup, out, Brain(), set(setup.idle), [], time.time(), []
        self.form, self.ours, self.own = None, {}, list(setup.own)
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
                secret = self.brain("holds", secrets=list(self.s.texts.values()), texts=rows)["holds"]
                rows = ["(a given text stood here)" if h else x for x, h in zip(rows, secret)]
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

    def own_label(self, label):
        """The label of a box is a word of the form, and may stay in a question, also when a record has the same word."""
        if label and not self.brain("old", folder=self.s.home, table=self.s.table, texts=[label])["old"][0]:
            self.own.append(label)

    def fixed(self, texts):
        """The one place where words of a screen become words that may be written down: in a map, a report, a log or a question."""
        hidden = [*self.typed, *self.s.texts.values()]
        return self.brain("fixed", folder=self.s.home, table=self.s.table, hidden=hidden, own=self.own, texts=texts)["texts"]

    def new_words(self, before):
        """The longest words that were not on the screen before: what a map waits for. No digits, nothing typed, nothing of an old record."""
        now, old = self.look()["lines"], self.brain("look", frame=before, table=self.s.table)["lines"]
        found = [p.strip() for a, b in zip(now, old) for p in re.split(r"[\u2500-\u259f|]| {2,}", a) if before is self.f or p.strip() not in b]
        got = [x["fixed"] for x in self.fixed([p for p in found if p and not re.search(r"\d", p)])]
        return max((x for x in got if x), key=len, default=None)

    def asked_words(self, q):
        """The fixed words of a question as they stand on the screen. A name of the shop in it is left out. Without fixed words nothing is learned."""
        line = self.look()["lines"][q["row"]]
        left = re.split(r"[(\[<]\s*[^\W\d_]\s*/", line)[0].rstrip()
        words = self.fixed([re.split(r"[\u2500-\u259f|]| {2,}", left)[-1].strip()])[0]["fixed"]
        if not words:
            raise NotLearned("the program asks something, and no fixed words of the question are left without the values of a record")
        return words

    # ---- press ----
    def _gate(self, press, name):
        why = self.brain("may", frame=self.f, table=self.s.table, press=press, around=self.around())["refused"]
        if why:
            self.note("not pressed", key=name)
            raise Danger(f"{name} is called {self.fixed([str(why)])[0]['fixed'] or 'something dangerous, with a value in it'!r}")

    def press(self, name, quiet=0.1):
        self._gate({"key": name}, name)
        self.keys.append(name)
        self.note("key", key=name)
        self.hands("key", name=name)
        return self.still(quiet)

    def command(self, letter, quiet=0.1, name=None):
        """One letter as an answer or a choice of a menu. `name` stands for it in every record when a person gave it."""
        self._gate({"command": letter}, name or letter)
        self.keys.append(f"={name or letter}")
        self.note("answer", letter=name or letter)
        self.hands("key", byte=self.s.byte(letter))
        return self.still(quiet)

    def type(self, at, text, ours=True):
        self._gate({"typed": text[0]}, "a letter")
        self.note("typed", at=at, **({"value": text} if ours else {"value": "not written down"}))
        self.typed.append(text)
        got = self.hands("type", letters=[self.s.byte(c) for c in text], box=at)
        self.still()
        self.ours[tuple(at)] = self.raw(at)
        return got

    def go(self, steps):
        """Keys that a person gave: a name, or =text. The real text of a placeholder is known only here."""
        for step in steps:
            self.steps.append((step, self.f))
            if not step.startswith("="):
                self.press(step, quiet=self.s.quiet)
                continue
            text = real_text(step[1:], self.s.texts)
            if len(text) == 1:
                self.command(text, quiet=self.s.quiet, name=step[1:])
            else:
                here = self.look()["here"]
                at = here or [*self.f["cursor"], 79 - self.f["cursor"][1]]
                left = text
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
        """What a person said to exactly this question, all its lines. An answer is used only when the question holds nothing of a record."""
        got = next((t["answer"] for t in self.s.told if t["question"] == asks["text"]), None)
        if got is not None and any(x["hides"] for x in self.fixed(asks["text"].split(" / "))):
            raise NotLearned("the program asks something, and a line of the question holds a value of an old record")
        if got is not None:
            self.s.used.add(asks["text"])
        return got

    def ask_person(self, asks, answers):
        """A line with a value of an old record is never written down, so such a question cannot be handed on."""
        text = asks["text"]
        if any(x["hides"] for x in self.fixed(text.split(" / "))):
            raise NotLearned("the program asks something, and a line of the question holds a value of an old record")
        raise Asked(text, answers)

    def answer(self, asks):
        """One letter for a question. The gate decides again when the key is pressed. Unknown stops the copy: No can be as wrong as Yes."""
        letter = self.told(asks) if asks["judged"] == "unknown" else asks["yes"] if asks["judged"] == "harmless" and not asks["more"] else asks["no"]
        if letter is None:
            self.ask_person(asks, [asks["yes"], asks["no"]])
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
                    self.ask_person(asks, [a["word"].strip() for a in answers])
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
