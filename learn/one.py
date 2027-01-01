"""One copy of a program: look, press, fill, end. Every key goes through one gate, the Rust function that knows what the screen calls it.

Rules of general use only. No name of a program, no word of one, no place on one screen stands here.
What is written down is private to the shop. Only `share.py` decides what may go out.
"""
import json, os, pathlib, re, subprocess, sys, threading, time

import ask
from box import REPO, Gone, Hands

sys.path.append(str(REPO / "spikes/2a"))  # `hands` stands beside this file in the container too, and it needs its own helper
from hands import TICKS

BRAIN = os.environ.get("LEARN_BRAIN") or REPO / "target" / "debug" / "learn"
SCREENS = os.environ.get("LEARN_SCREENS") == "1"  # whole screens can hold old records: only for work on the learner, only outside the repo
LAST_KEYS = ["Enter", "PageDown", "F10", "F2", "CtrlEnd", "CtrlW", "Esc"]  # some programs write a line when it is left


MUST_READ = "a person must read this question: "


class Danger(Exception):
    """A dangerous word stands on the screen and nobody allowed this key there, or it answers a question that nobody read. It was not pressed.
    `asked`: the question."""

    def __init__(self, why, asked=""):
        super().__init__(why)
        self.asked = asked


class Stuck(Exception):
    """The learner cannot go on in this copy."""


class Ended(Stuck):
    """The form is over. This place belongs to the screen after it, and nothing was sent there."""


class Unproven(Stuck):
    """Nobody can tell that this place is a box of the form. Nothing was sent, or only the first letter."""


class Differs(Unproven):
    """The place shows something else than what was typed so far."""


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
KINDS = dict(ended=Ended, differs=Differs)
FAST = 0.03  # seconds a screen has to stand still between two letters


def moved(a, b, idle=()):
    """How many cells and lines differ."""
    at = [i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y and i not in idle]
    return len(at), len({i // 80 for i in at})


class Copy:
    way, opened = (), ()  # the screens before the form opened, and the form as it opened
    had, mark, wrote = (), 0, False  # boxes begun, files changed when the last one began, and whether a file changed since then
    values = {}  # the record that this copy looks for
    answering = moved_on = False
    alone = None  # the form as it was last seen with nothing over it, and its boxes that held our own text there
    under = pending = None  # the yes for a whole form that the next key goes in by, and the last key that went in by one

    def __init__(self, setup, out):
        self.s, self.out, self.brain, self.idle, self.keys, self.t0, self.typed = setup, out, Brain(), set(setup.idle), [], time.time(), []
        self.emptying = False  # is a box being emptied right now?
        self.since, self.calm = [], False  # every screen since the last key, and whether we looked long enough at the last one
        self.into = None  # the place that a private text is going into right now
        self.hidden = {}  # where a private text shows: place -> what stands in front of it, and what it shows
        self.entered, self.run = {}, []  # the last text of each place, and every key with the screen it went in on: for the proof
        setup.seen.append(self.entered)
        self.form, self.ours, self.shown, self.stood, self.tried, self.split, self.path = None, {}, {}, {}, None, 0, 0
        self.hands = Hands(setup.folder, out, setup.private)
        self.put_in = {}  # the screens before and after our text went into a place, and the text
        self.steps = []  # (press, frame before it): how the map gets its words to wait for
        self.hands("start", lines=setup.lines, letters=setup.number, conf=setup.conf)
        self.f = None

    def __enter__(self):
        return self

    def __exit__(self, *_):
        try:
            self.settle()
        except Exception:  # whatever broke here: what nobody could look at ends the yes
            (screen, kind, at), *_ = self.pending
            self.pending = None
            self.s.allowed.ended(screen, kind, at, ["nobody could see what the key did, because the program stopped"])
        finally:
            self.hands.close()
            self.brain.close()

    def note(self, what, **more):
        self.s.private.add(self.out / "trail.jsonl", {"t": round(time.time() - self.t0, 2), "what": what, **more})

    # ---- what nobody may write down ----
    def front(self, at, frame):
        """What stands in front of a place in its line, without a clock."""
        return bytes(0 if at[0] * 80 + i in self.idle else b for i, b in enumerate(cells(frame)[at[0] * 80 : at[0] * 80 + at[1]]))

    def hide(self, at, start):
        """The cells of this place that really changed since `start`, when a private text went in, are hidden from now on."""
        (r, c, n), now, was = at, self.raw(at), cells(start)[at[0] * 80 + at[1] : at[0] * 80 + at[1] + at[2]]
        wide = max((i + 1 for i in range(n) if now[i] != was[i]), default=0)
        if wide and self.front(at, start) == self.front(at, self.f):
            self.hidden[(r, c)] = (wide, self.front(at, self.f), now[:wide])

    def places(self):
        """Where a private text still stands, or can stand: the place shows the same as then, or the same words stand in front of it."""
        return [[r, c, n] for (r, c), (n, front, shown) in self.hidden.items() if self.raw([r, c, n]) == shown or (front.strip(b"\0 ") and self.front([r, c, n], self.f) == front)]

    # ---- look ----
    def still(self, quiet=0.1, limit=6.0):
        for _ in range(12):
            f = self.hands("still", ignore=sorted(self.idle), quiet=quiet, limit=limit)
            if "picture" not in f:
                break
        else:
            raise Stuck("a picture stays on the screen, and we read only text")
        self.f = f
        self.since = [*self.since[-11:], f]
        if SCREENS:
            rows = self.brain("look", frame=f, table=self.s.table)["lines"]
            for r, c, n in [*self.places(), *([self.into] if self.into else [])]:
                rows[r] = rows[r][:c] + "*" * n + rows[r][c + n :]
            self.s.private.add(self.out / "screens.txt", f"[{time.time() - self.t0:.1f}] cursor {f['cursor']}\n" + "\n".join(f"{n:2d}|{x.rstrip()}" for n, x in enumerate(rows) if x.strip()))
        return f

    def around(self):
        """What the gate has to know besides the screen: the form, our own values that still stand in it, the clock, what a person said."""
        ours = [list(at) for at, shown in self.ours.items() if self.raw(at) == shown]
        return dict(before=self.form, ours=ours, moving=sorted(self.idle), since=self.since, told=[*self.s.told, *self.s.allowed.told(self.s.texts)], said=self.s.allowed.said(), forms=self.s.allowed.forms(),
                    under=self.alone and dict(screen=self.alone[0], ours=self.alone[1]),
                    private=dict(places=self.places(), texts=self.s.private.texts(), salt=self.s.private.salt))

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
        return max((f for f, h, c in zip(found, hides, self.s.private.clean(found)) if not h and f == c), key=len, default=None)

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
        self.settle()
        if text:
            text = {"shop": False, **text, "filled": self.put_in.get(tuple(text["at"]))}
        form = dict(way=list(self.way), opened=list(self.opened), had=[list(b) for b in self.had[:-1]], wrote=self.wrote)
        got = self.brain("may", frame=self.f, table=self.s.table, press=press, around=self.around(), form=form, text=text)
        no = got["refused"]
        self.under = got.get("under") and (*got["under"], text["at"])
        if not no or no["kind"] in ("walk", "nothing"):
            return no and no["kind"]
        self.note("not pressed", key=name, kind=no["kind"])
        if no["kind"] == "allow" and self.emptying and press == {"key": "Delete"}:
            raise Danger(f"Delete stays out: {no['why']['word']!r} stands on the screen, and there is another way to empty a box")
        if no["kind"] == "allow" and not (self.calm and no["why"]["calm"]):
            # Before a person is asked, the screen has to stand still for a moment. Only a clock may go on, and the cursor with it.
            for _ in range(3):
                self.since = [self.f]  # all that was seen goes to the gate, and only the gate says what a clock is
                for _ in range(6):
                    time.sleep(0.4)
                    self.still(0.05)
                got = self.brain("may", frame=self.f, table=self.s.table, press=press, around=self.around(), form=form, text=text)["refused"]
                self.calm = not got or got["kind"] != "allow" or got["why"]["calm"]
                if self.calm:
                    return self._gate(press, name, text)
            raise Danger(f"{name} stays out: {no['why']['word']!r} stands on the screen, and the screen does not stand still, so nobody can say yes to it")
        if no["kind"] == "allow":
            [kind], want = press, no["why"]
            key = want["kind"] or dict(key=name, command=f"={name}", typed="text")[kind]  # never the letter itself when a person gave it
            if self.s.allowed.ask(want, key, (self.look()["lines"], self.f["cursor"])):
                return self._gate(press, name, text)
            raise Danger(f"{name} stays out: {want['word']!r} stands on the screen, and nobody allowed this key there")
        if no["kind"] == "question":
            raise Danger(f"{name} stays out: {MUST_READ}{no['why']}", no["why"])
        raise KINDS.get(no["kind"], Unproven)(f"{name} stays out: {no['why']}")

    def settle(self):
        """A yes for a whole form ends when a key that went in by it did more than move the cursor and change its own box."""
        if self.pending:
            (screen, kind, at), on, places = self.pending
            if self.f is on:
                self.still()  # nobody looked since the key went in
            around = {**self.around(), "told": [], "forms": []}
            # Both screens go to the list, so what was private on one of them is hidden on both.
            around["private"]["places"] += [p for p in places if p not in around["private"]["places"]]
            did = self.brain("effect", before=on, frame=self.f, table=self.s.table, around=around, at=at)["did"]
            did += ["a file of the copy changed"] if self.f["changes"] != on["changes"] else []
            self.pending = None
            if did:
                self.note("the yes ends", key=kind, at=at)
                self.s.allowed.ended(screen, kind, at, did)

    def _yes(self, press, name, text=None):
        """For a key: every answer of the gate that is not a plain yes stops it."""
        if self._gate(press, name, text):
            raise Unproven(f"{name} stays out: nobody can tell what it does here")

    def _send(self, may, do, press, source=None, **more):
        """A key goes in only on the screen that the gate looked at, every place of it. When the program drew something in between, also the
        digit of a clock, the gate looks again. `source`: the box of the record whose value this letter belongs to."""
        for turn in range(9):
            may()
            if not self.opened and (not self.way or self.way[-1] is not self.f):
                self.way = [*self.way, self.f]
            self.sent_on = self.f
            whole = [list(at) for at, shown in self.ours.items() if self.raw(at) == shown]
            alone = self.opened and (len(whole) == len(self.ours) or self.had and self.in_box(self.had[-1])) and (self.f, whole)
            # Noted before the key leaves us: when the answer never comes, the key can have gone in all the same.
            self.pending = self.under and (self.under, self.f, self.places())
            got = self.hands(do, seen=self.f.get("whole"), **more)
            self.s.gaps.append(got.get("gap", 0.0))
            if got.get("taken"):
                self.since, self.calm = [], False
                self.alone = alone or self.alone
                self.run.append({"on": self.f, "press": press, "from": source})
                return
            self.pending = None
            if not got.get("moved"):
                # It is not sent again: the program may have thrown it away with all keys that waited. It counts for nothing.
                self.note("not taken", key=more.get("name") or do)
                raise Stuck("the program did not take the key")
            before = self.f
            self.still()
            if turn >= 3 and before["rows"] == self.f["rows"]:  # nobody pressed a key, so this moves by itself
                self.idle |= {i for i, (a, b) in enumerate(zip(cells(before), cells(self.f))) if a != b and {a, b} <= TICKS}
                self.still()
        raise Stuck("the screen does not stand still, so no key can be sent to what we saw")

    def press(self, name, quiet=0.1, at=None):
        """One key. With `at` it is Enter for a box, also an empty one: the box is proven again on every screen that the key could meet,
        because Enter alone can take a line of a menu."""
        if self.answering:
            self.steps.append((name, self.f))

        def may():
            if at:
                self.prove(at)
            self._yes({"key": name}, name, at and dict(at=list(at)))

        self._send(may, "key", {"key": name}, name=name)
        self.keys.append(name)
        self.note("key", key=name)
        return self.still(quiet)

    def command(self, letter, quiet=0.1, name=None):
        """One letter as an answer or a choice of a menu. `name` stands for it in every record when a person gave it."""
        if self.answering:
            self.steps.append((f"={letter}", self.f))
        name = name or letter
        if name != letter:
            self.s.private.hold(letter)
            self.into = [*self.f["cursor"], 1]
        self._send(lambda: self._yes({"command": letter}, name), "key", {"command": letter}, byte=self.s.byte(letter))
        self.keys.append(f"={name}")
        self.note("answer", letter=name)
        self.still(quiet)
        if name != letter:
            self.hide([*self.sent_on["cursor"], 1], self.sent_on)
            self.into = None
        return self.f

    def begin(self, at):
        """The next box. Did a file change since the last one began? That is how a form looks that is over."""
        self.wrote, self.mark, self.had = self.changed(), self.f["changes"], [*self.had, at]

    def changed(self):
        return bool(self.had) and self.f["changes"] > self.mark

    def prove(self, at, letter="x", given=False, shop=False):
        """Stops when this place is no proven box of the form. Words in it can be a value or the line of a menu, and only the cursor
        can tell: it walks inside a value."""
        text = dict(at=list(at), given=given, shop=shop)
        if self._gate({"typed": letter}, "a text", text) != "walk":
            return
        seen, keys = [self.f], ["Right", "Left"]
        while keys:
            was, key = self.f, keys.pop(0)
            seen.append(self.press(key))
            row, col = self.f["cursor"]
            if row != at[0] or not at[1] <= col < at[1] + at[2]:
                break
            if key == "Right" and keys and col == at[1] + at[2] - 1 > at[1] and [was["cursor"], was.get("print")] == [self.f["cursor"], self.f.get("print")]:
                # In the last place of a box Right does nothing. Then it walks the other way, and the gate asks for the same proof.
                seen, keys = [self.f], ["Left", "Right"]
        if len(seen) < 3 or self._gate({"typed": letter}, "a text", dict(text, walked=seen)):
            raise Unproven("a text stays out: the cursor does not walk inside this place, so it is no box for text")

    def type(self, at, text, ours=True, given=False, skip=False, source=None):
        """Letter by letter. The first one needs the proof of the place. Each later one needs a screen where only this place changed, and
        it shows exactly what went in so far. The key goes in only on the very screen that the gate said yes to.

        A letter that changes nothing gets a second chance, because a key can be lost. Then the text stops, or with `skip` (only when the
        learner finds out which letters a box takes) it goes on without that letter.

        `ours`: the learner invented this text itself. Every other text is private from its first letter on."""
        if not ours:
            self.s.private.hold(text)
            self.into = list(at)
        shop = not ours and not given
        self.put_in.pop(tuple(at), None)
        self.note("typed", at=list(at), **({"value": text} if ours else {"value": "not written down"}))
        self.typed.append(text)
        self.entered[tuple(at)] = text
        self.ours.pop(tuple(at), None)
        start, took, silent, last, looks, marks = None, "", [], b"", 0, 0
        self.tried = None  # the last letter that was sent
        self.stood.setdefault(tuple(at), self.raw(at))
        n = 0
        while n < len(text):
            ch = text[n]
            may = (lambda: self.prove(at, ch, given, shop)) if start is None else (lambda: self.next_letter(at, start, took, ch, given, shop))
            for _ in range(1 if given else 2):
                try:
                    self._send(may, "letter", {"typed": ch}, source, byte=self.s.byte(ch))
                except Unproven:
                    # A program that still draws moves the cursor away for a moment. Only a person's own text waits for it to come back.
                    looks += 1
                    if not given or start is None or looks > 3:
                        raise
                    self.still(self.s.quiet)
                    break
                on, self.tried = self.sent_on, ch
                self.still(FAST)
                if not ours:
                    self.hide(at, start or on)
                if self.f.get("print") != on.get("print"):
                    start, took, last, n = start or on, took + ch, cells(on)[at[0] * 80 + at[1] : at[0] * 80 + at[1] + at[2]], n + 1
                    break
            else:
                if start and ch in ".,/-" and self.s.byte(ch) in self.raw(at):
                    n, marks = n + 1, marks + 1  # the box prints this mark itself. What it shows in the end is compared with it
                    continue
                silent.append(n)
                if not skip:
                    break
                n += 1
        self.into = None
        self.shown[tuple(at)] = self.raw(at)
        if given:
            at = [*at[:2], min(at[2], max(len(took), 1))]  # nobody knows how wide such a box is, so only what we typed is ours
        if start and self.brain("shows", before=start, frame=self.f, table=self.s.table, at=list(at), typed=took)["shows"]:
            self.ours[tuple(at)] = self.raw(at)  # and never words that the program put there
            if ours:
                self.put_in[tuple(at)] = (start, self.f, took)
        return dict(typed=len(took) + marks, silent=silent, last=last)  # `last`: what stood in the box right before its last letter

    def next_letter(self, at, start, took, ch="x", given=False, shop=False):
        """Stops unless this place shows exactly what went in since `start`, and nothing else changed. Nothing went in: it is being emptied."""
        if self._gate({"typed": ch}, "the next letter", dict(at=list(at), given=given, shop=shop, typed=[start, took])):
            raise Unproven("the next letter stays out: nobody can see what the last one did")

    def in_box(self, at):
        """Does the cursor still wait in this box? Just behind it can be the first place of its neighbour."""
        here, (row, col) = self.look()["here"], self.f["cursor"]
        return here == list(at) or here is None and row == at[0] and at[1] <= col <= at[1] + at[2]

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
            elif step[2:-1] in self.values:
                # A value of the record is no text of a person: the place has to prove that it is a box, like every box of a form.
                at = self.look()["here"] or [*self.f["cursor"], 79 - self.f["cursor"][1]]
                self.opened = [self.f]
                try:
                    self.type(at, text, ours=step[2:-1] not in self.s.secret, source=step[2:-1])
                finally:
                    self.opened = ()
                self.still(self.s.quiet)
                self.moved_on = not self.in_box(at)
            elif len(text) == 1:
                self.command(text, quiet=self.s.quiet, name=step[1:])
            else:
                here = self.look()["here"]
                at = here or [*self.f["cursor"], 79 - self.f["cursor"][1]]
                for _ in range(4):  # a program that still draws its first screen loses the first keys
                    if 0 not in self.type(at, text, ours=False, given=True)["silent"]:
                        break
                self.still(self.s.quiet)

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
        """Empty the box, key by key. Backspace first, because it never leaves a box. Home and End can jump away in a list, and Delete
        there takes a record away. So before every key the box has to show what it had, or a part of it, and nothing else changed. It ends
        when the box shows what stood there before our text: one Backspace more can leave it, for the line of another record."""
        text = self.content(at)
        if not text.strip() or self.raw(at) == self.stood.get(tuple(at)) and not re.search(r"[1-9A-Za-z]", text):
            return  # it is empty already
        start = None
        for how in (("Backspace",), ("Home", "Delete"), ("End", "Backspace")):
            try:
                for k in how:
                    for _ in range(at[2] if k in ("Backspace", "Delete") else 1):

                        def may():
                            self.prove(at) if start is None else self.next_letter(at, start, "")
                            self.emptying = True
                            try:
                                self._yes({"key": k}, k, dict(at=list(at)))
                            finally:
                                self.emptying = False

                        self._send(may, "key", {"key": k}, name=k)
                        on, start = self.sent_on, start or self.sent_on
                        self.still(FAST)
                        if not self.in_box(at):
                            return
                        if self.raw(at) == self.stood.get(tuple(at)):
                            return
                        if self.f.get("print") == on.get("print"):
                            break
            except Danger:
                continue
            if not re.search(r"[1-9A-Za-z]", self.content(at)):
                return

    def where(self, before, form, seen):
        """What stands on the screen now: a box, a question, a row of answers, a window, or nothing we know."""
        now = self.look(before=form)
        if now["asks"] and now["asks"]["active"] and now["asks"]["yes"] and not now["field"] and not self.filled(now["asks"]["row"], form):
            return "question", now
        if now["answers"]:
            return "answers", now
        n, lines = moved(self.f, before, self.idle)
        if self.look(before=before)["window"]:
            return "window", now
        if now["here"]:
            return "box", now
        return ("window" if n >= 60 and lines >= 3 else "other"), now

    def filled(self, row, form):
        """A yes or no of the form that has its answer: its words stand there since the form opened, and a box on that line is filled."""
        mine = [(c, n) for r, c, n in self.had if r == row]
        same = lambda i: any(c <= i < c + n for c, n in mine) or cells(form)[row * 80 + i] == cells(self.f)[row * 80 + i]
        return bool(mine) and form["rows"] == self.f["rows"] and all(same(i) for i in range(80))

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
        self.settle()
        got = self.hands.keep(name)
        self.note("files", changes=got["changes"][-40:], keys=got["keys"])
        return got

    def leave(self, steps):
        for k in steps:
            self.press(k)
        time.sleep(0.3)
        self.still(0.3)
