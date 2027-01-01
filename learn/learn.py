"""Learns one form of one old program. See docs/learner.md for the steps and the rules.

    ./scripts/learn <program folder> --run "PROGRAM.EXE" --menu Down Enter --out <folder>

Writes form.json, map.json, report.json and page.md, or says exactly why it could not. Nothing here knows a program:
what a person gave stands in the report, word for word.
"""
import argparse, concurrent.futures, datetime, hashlib, json, os, pathlib, re, shutil, sys, tempfile, time

import ask
from allow import Allowed
from fetch import fetch
from follow import asks_for, open_again, type_record
from one import BOX, LAST_KEYS, REPO, Asked, Brain, Copy, Danger, Gone, NotLearned, Stuck, bare, cells, placeholders
from out import PLAIN, Out, Private, Words, as_file
from texts import from_command
from walk import Walk

ANSWERS = {"map.json", "form.json", "corrections.json", "found.json", "manifest.json"}
PRIVATE = "Private to the shop. This can hold words from the shop's book. Only `scripts/learn share` decides what may go out."
AT_ONCE = 4  # emulators
CLOCK = 200  # more cells than this are no clock, but another screen
ROUNDS = 8  # copies that may get stuck before we give up


def keep_away(event, args):
    """The maps that were corrected by hand are the answer key. If this process ever opens one, it dies."""
    if event == "open" and isinstance(args[0], (str, bytes, os.PathLike)):
        p = pathlib.Path(os.fsdecode(args[0]))
        if p.name in ANSWERS and "programs" in p.parts:
            PLAIN.stop(f"the learner tried to read an answer: {p.name}")


def press_of(step):
    return {"text": step[1:]} if step.startswith("=") else {"key": step}


def steps_of(keys, wait=None):
    got = [dict(press=press_of(k)) for k in keys]
    if got and wait:
        got[0]["waitFor"] = wait
    return got


def number(column):
    return column["type"] not in ("C", "D", "L", "M", "text", "text-nul", "text-len", "padding")


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def write_tested(out, built, shas, private=PLAIN):
    """Writes exactly the objects that were tested. What stands in the files is read back and must have the same hash."""
    for name, sha in shas.items():
        if digest(built[name]) != sha:
            raise NotLearned(f"the {name} changed after the test")
    try:
        for name in shas:
            private.exact(out / f"{name}.json", as_file(built[name]).encode())
    except Private as e:
        for name in shas:
            (out / f"{name}.json").unlink(missing_ok=True)
        raise NotLearned(f"{e}, so the form does not go out") from None
    for name, sha in shas.items():
        if digest(json.loads((out / f"{name}.json").read_text("utf8"))) != sha:
            for n in shas:
                (out / f"{n}.json").unlink(missing_ok=True)
            raise NotLearned(f"the file of the {name} is not what was tested")


def runs(places):
    """Single cells to (row, column, length)."""
    got = []
    for i in sorted(places):
        r, c = divmod(i, 80)
        if got and got[-1][0] == r and got[-1][1] + got[-1][2] == c:
            got[-1][2] += 1
        else:
            got.append([r, c, 1])
    return got


def at_the_end(values, boxes, letters):
    """The same record, and every free text begins with these letters: AA sorts first, ZZ sorts last. What a box allows is not changed."""
    free = {b["key"] for b in boxes if b["guess"]["kind"] == "text" and b["whose"] == "ours" and not any(b.get(x) for x in ("choices", "pool", "further")) and not b["guess"].get("mask")}
    return {k: letters + v[2:] if k in free and len(v) > 4 else v for k, v in values.items()}


class Learner:
    def __init__(self, a, private=None):
        self.private = private or Out(Brain)  # one list of private texts for the whole run, and one way out
        self.a, self.t0, self.copies, self.work = a, time.time(), 0, a.work
        self.title = None  # of the form, once it is open
        self.asked = []  # questions that only a person can answer, seen on the way
        self.texts = {}  # what a person gave to type. It never leaves this process but to the old program
        self.told = [one if isinstance(one, dict) else ask.told(one) for one in a.answer]
        self.answers = {kind: self.said(kind) for kind in ("save", "letters", "show")}  # read now, so that a bad one stops before anything runs
        a.letters = self.answers["letters"] or a.letters
        a.show = self.answers["show"] or a.show or []  # an answer corrects what stood on the command line
        a.start, a.menu, a.show = (placeholders(w, getattr(a, w), self.texts) for w in ("start", "menu", "show"))
        self.brain, self.file = Brain(), None  # once it is known, every try is read from the file of the record and no other
        for name, real in self.texts.items():
            self.private.hold(real)
            try:
                real.encode(f"cp{a.letters}")
            except UnicodeEncodeError:
                self.private.stop(f"{name} has a letter that is not in the table {a.letters}")
        home, encode = self.stage(), f"cp{a.letters}"
        self.s = argparse.Namespace(folder=str(home), home=str(home), lines=a.run.split(";"), number=a.letters, table=encode, conf=dict(x.split("=", 1) for x in a.conf), idle=[],
                                    start=a.start, menu=a.menu, quiet=a.quiet, seed=1, told=self.told, private=self.private, allowed=Allowed(a.out, a.wait, self.private, a.allowed, a.again), own=set(), added=None, tries=(), given_end=[press_of(k) for k in self.answers["save"] or []], given_row=0, seen=[], gaps=[], secret=set(), texts=self.texts, byte=lambda ch: ch.encode(encode)[0])
        self.pool = concurrent.futures.ThreadPoolExecutor(AT_ONCE)

    def said(self, kind, **words):
        """What a person answered to a question of our own, or None. Every answer stands in the report as given."""
        try:
            return ask.answer(self.told, kind, **words)
        except ask.BadAnswer as e:
            raise ask.BadAnswer(f"the answer to {ask.QUESTIONS[kind][0].format(**words)}: {e}") from None

    def say(self, text):
        line = f"[{time.time() - self.t0:6.1f}] {text}"
        self.private.say(line)
        self.private.add(self.work / "learn.log", line)

    def stage(self):
        """The program and its book, and nothing else of its folder: no map, no form, no manifest."""
        home, given = self.work / "stage", self.a.folder
        parts = [p for p in ("files", "book") if (given / p).is_dir()]
        if parts:
            home.mkdir()
            for part in parts:
                fetch(given, part, self.work / part)
                shutil.copytree(self.work / part, home, dirs_exist_ok=True)
        else:
            fetch(given.parent, given.name, home)
        for f in list(home.rglob("*")):
            if f.name.lower() in ANSWERS or f.name == ".gitkeep":
                f.unlink()
        self.given = {str(f.relative_to(home)): hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(home.rglob("*")) if f.is_file()}
        return home

    def new(self, name):
        self.copies += 1
        return self.work / f"{self.copies:03d}-{name}"

    def setup(self, **more):
        return argparse.Namespace(**{**vars(self.s), **more})

    def each(self, jobs):
        """Independent copies, four at a time, in the order they were asked."""
        return [f.result() for f in [self.pool.submit(*j) for j in jobs]]

    def old(self, texts):
        return self.brain("old", folder=self.s.home, table=self.s.table, texts=[t or "" for t in texts])["old"]

    # ---- 1. unchanged copies ----
    def unchanged(self):
        def one(out):
            with Copy(self.s, out) as c:
                c.open()
                idle, form = c.watch(), c.f
                try:
                    c.leave(["Esc", "Esc"])
                except Danger:
                    pass
                return form, idle, c.keep()["changes"], out / "after"

        try:
            for _ in range(3):
                a, b = self.each([(one, self.new("unchanged")) for _ in range(2)])
                differ = {i for i, (x, y) in enumerate(zip(cells(a[0]), cells(b[0]))) if x != y}
                if len(set(a[1]) | set(b[1]) | differ) <= CLOCK:
                    break
                self.s.quiet *= 2  # so much is no clock: a copy was read before its screen was finished
                self.say(f"two unchanged copies do not show the same screen, so each step now waits for {self.s.quiet:.1f} still seconds")
            else:
                raise NotLearned("two unchanged copies never showed the same screen")
        except Asked as e:
            raise NotLearned(str(e), [e.open]) from None
        except (Stuck, Danger, Gone) as e:
            raise NotLearned(f"the way to the form does not work: {e}") from None
        self.s.idle = sorted(set(a[1]) | set(b[1]) | differ)
        self.own_files = sorted({f for f, _ in a[2]} & {f for f, _ in b[2]})
        self.s.own, self.visit = set(self.own_files), a[3]  # from now on a copy that only looks ends at any other change
        self.first_form = a[0]
        self.say(f"unchanged twice: {len(self.s.idle)} cells move by themselves, {len(self.own_files)} files change by themselves")

    # ---- 2. find the boxes ----
    def walk(self):
        self.w, why = Walk(), None
        w = self.w
        for n in range(ROUNDS):
            out = self.new("walk")
            try:
                with Copy(self.s, out) as c:
                    try:
                        c.open()
                        c.watch(1.2)
                        add = c.add()
                        trail, end = w.run(c)
                    except Asked as e:
                        self.say(f"walk {n + 1}: {e}")
                        raise NotLearned(str(e), [e.open]) from None
                    except (Stuck, Danger) as e:
                        why = e
                        self.say(f"walk {n + 1}: {e}")
                        w.failed()
                        continue
                    boxes = sum(t["kind"] == "box" for t in trail)
                    self.say(f"walk {n + 1}: {boxes} boxes, stopped: {end}")
                    steps = list(c.steps)
                    kept = c.keep()
            except Gone as e:
                why = e
                self.say(f"walk {n + 1}: {e}")
                continue
            if end not in ("a file changed", "answered", "back in a box we had") and not trail[-1:] and n < ROUNDS - 1:
                why = end
                continue
            if boxes < 2:
                why = f"{boxes} boxes, and then {end}"
                continue
            self.trail, self.end, self.add, self.kept, self.form, self.steps_seen, self.split, self.path, self.rounds = trail, end, add, kept, c.form, steps, c.split, c.path, n + 1
            self.s.added = add
            return
        raise NotLearned(f"no copy came to the end of the form: {why}")

    # ---- 3. a first map, without columns ----
    def draft(self):
        known = self.w.known
        boxes = [t["at"] for t in self.trail if t["kind"] == "box" and t["at"] in known]
        typed = [known[b]["value"] for b in boxes if known[b]["value"]]
        labels = [known[b]["label"] for b in boxes]
        labels = [None if not x or any(bare(v) in bare(x) for v in typed if len(bare(v)) > 3) else x for x in labels]
        labels = [None if o else x for x, o in zip(labels, self.old(labels))]
        fixes = json.loads(self.a.fixes.read_text("utf8"))["fixes"] if self.a.fixes else []
        fill = [b for b in boxes if known[b]["whose"] in ("ours", "letter", "borrowed")]
        self.kept_boxes = [b for b in boxes if b not in fill]
        self.names = self.brain("names", boxes=[(labels[boxes.index(b)], b) for b in fill], fixes=fixes)
        self.boxes = []
        for b, n in zip(fill, self.names):
            k = known[b]
            self.boxes.append(dict(key=n["key"], at=list(b), whose=k["whose"], how=k["how"], guess=k["guess"], capitals=k["capitals"], first=k["value"]))
        self.s.secret = {b["key"] for b in self.boxes if b["whose"] == "borrowed"}
        # Questions and windows between the boxes, and what came after the last one.
        last = max(i for i, t in enumerate(self.trail) if t["kind"] == "box")
        self.between = [dict(whenShown=t.get("asks") or t["words"], press=[press_of(k) for k in t["keys"]]) for t in self.trail[:last] if t["kind"] != "box" and t["keys"] and (t.get("asks") or t["words"])]
        self.tail = self.trail[last + 1 :]
        self.draft_keys()

    def draft_keys(self):
        start, menu, frames = [], [], self.steps_seen
        for i, (step, frame) in enumerate(frames[:-1]):
            step = self.shown_choice(step, frame)
            (start if i < self.split else menu).extend(steps_of([step], self.waits_for(frame, frames[i - 1][1] if i else None)))
        self.start_steps, self.menu_steps = start, menu

    def shown_choice(self, step, frame):
        """One letter that the menu itself shows, like 3 in "3. Items", is no secret. Any other text keeps its placeholder."""
        real = self.texts.get(step[2:-1], "") if step.startswith("={") else ""
        lines = self.brain("look", frame=frame, table=self.s.table)["lines"] if len(real) == 1 else []
        return f"={real}" if any(re.search(rf"(?<!\w){re.escape(real)}(?!\w)", x) for x in lines) else step

    def waits_for(self, frame, before):
        """Words that stand on this screen and not on the one before."""
        return self.words(dict(on=[frame], before=[before] if before else []))

    def words(self, moment, also=(), old=False):
        """The longest words of this moment that are no text of a person and no value of the shop. `old`: also words that stood before."""
        got = self.brain("words", moment=moment, table=self.s.table)
        typed = [bare(v) for v in self.texts.values() if len(v) > 1] + [bare(v) for v in also if len(bare(v)) > 2]
        for found in (got["new"], got["old"] if old else []):
            found = [f for f in found if not any(t and t in bare(f) for t in typed)]
            for f, h, c in zip(found, self.old(found), self.private.clean(found)):
                if not h and f == c:
                    return f

    def plan(self, end, after, leave):
        inside = {r * 80 + c + i for r, c, n in [b["at"] for b in self.boxes] + self.kept_boxes for i in range(n)}
        rules = [{"key": b["key"], "screen": "main", "at": b["at"], "column": b["key"], "required": True, "maxBytes": b["at"][2], "letters": "as_typed", "readBack": "trimmed"} for b in self.boxes]
        return dict(startKeys=self.start_steps, pathKeys=self.menu_steps, boxes=rules, maskedCells=[list(b) for b in self.kept_boxes] + runs(set(self.s.idle) - inside),
                    endKeys=end, afterSaveAnswers=self.between + after, leaveKeys=leave, keyColumn="", expectTitle=self.title)

    def record(self, seed, only=None):
        """Values for one record. With `only`, all boxes keep the values of seed 1 but this one."""
        return {b["key"]: self.value(b, seed if only in (None, b["key"]) else 1) for b in self.boxes}

    def value(self, b, seed):
        g = {k: v for k, v in b["guess"].items() if k != "mask"}
        if b.get("choices"):
            return b["choices"][seed % len(b["choices"])]
        if b.get("pool"):
            return b["pool"][seed % len(b["pool"])]
        if b["whose"] == "letter":
            return b["first"]
        if b["whose"] == "borrowed":
            return self.brain("borrow", folder=self.s.home, table=self.s.table, label=g["label"], slots=b["at"][2])["values"][b["how"]]
        for salt in range(40):
            v = self.brain("value", want=g, seed=seed + 100 * salt, way=b["how"])["value"]
            v = v.upper() if b["capitals"] else v
            # A short number that an old record has already would open that record. A box of one or two places is no such key:
            # so small a number is always in the book somewhere.
            if b["at"][2] <= 2 or not (v.isdigit() and self.brain("taken", folder=self.s.home, table=self.s.table, value=v)["taken"]):
                return v
        raise NotLearned(f"no new value for the box {b['key']}")

    # ---- 4. one ending for each copy ----
    def endings(self):
        """What could save: what happened by itself, a key that the screen calls save, then keys that often do."""
        esc, got = [dict(press={"key": "Esc"})] * 2, []
        if self.answers["save"]:
            keys = steps_of(self.answers["save"])
            got += [("the keys that a person gave", keys, [], []), ("the keys that a person gave, and Esc", keys, [], esc)]
        if self.end in ("a file changed", "the form is over") and not self.tail:
            # The last box itself saved. A map needs one key after it, and Esc is the one that adds no record.
            got.append(("Enter in the last box", steps_of(["Esc"], self.w.over), [], []))
        end, after = [], []
        for t in self.tail:
            say = t.get("asks") if t["kind"] == "question" else t["words"]
            if t["kind"] == "question" and end:
                after.append(dict(whenShown=say, press=[press_of(k) for k in t["keys"]]))
            else:
                end += steps_of(t["keys"], say)
        if end:
            got.append(("what the program asked", end, after, esc))
        look = self.brain("look", frame=self.form, table=self.s.table)
        shown = list(dict.fromkeys(k["key"] for k in look["keys"] if k["role"] == "save"))
        got += [(f"{k}, that the screen calls save", steps_of([k]), [], esc) for k in shown]
        return got + [(k, steps_of([k]), [], esc) for k in LAST_KEYS if k not in shown]

    def try_ending(self, one, values):
        name, end, after, leave = one
        got = type_record(self.s, self.plan(end, after, leave), values, self.new("end"), loose=True)
        # What the program asked on the way belongs to the ending from now on.
        for what, words, keys in got["extra"]:
            if what == "question":
                after = after + [dict(whenShown=words, press=[press_of(k) for k in keys])]
            else:
                end = end + steps_of(keys)
        got.update(name=name, values=values, plan=self.plan(end, after, leave), one=(name, end, after, leave), landed=self.landed(got, values), rows=self.ours_made(got, values))
        return got

    def ours_made(self, got, values):
        """How many living rows this copy made in the file where our values are. More than one is no record, whatever it holds."""
        if not got["after"]:
            return 0
        typed = {k: v for k, v in values.items() if v}
        rows = self.rows(got["after"], typed)
        return max((r["alive"] for r in rows if r["oldRowsSame"] and typed and len(r["found"]) * 2 >= len(typed)), default=0)

    def cuts(self, one):
        """The same ending with fewer keys after the save, longest first. A key too many can start and save a second record."""
        name, end, after, leave = one
        less = [(end, leave[:n]) for n in range(len(leave) - 1, -1, -1)] + [(end[:n], []) for n in range(len(end) - 1, 0, -1)] + [(steps_of(["Esc"]), [])]
        return [(f"{name}, cut to {len(e) + len(l)} keys", e, after, l) for e, l in less if (e, l) != (end, leave)]

    def landed(self, got, values):
        """The new row that the values are in, or None. A row with the deleted mark is no record."""
        if not got["after"]:
            return None
        typed = {k: v for k, v in values.items() if v}
        rows = [r for r in self.rows(got["after"], typed) if r["alive"] == 1 and r["oldRowsSame"] and len(r["found"]) * 2 >= len(typed)]
        return max(rows, key=lambda r: len(r["found"]), default=None)

    def rows(self, after, typed):
        return self.brain("landed", before=self.s.home, after=after, table=self.s.table, file=self.file, typed=typed)["landed"]

    def find_end(self):
        self.base = self.record(1)
        tries, best, self.tried_ends = self.endings(), [], []
        # They all go in on the same screen, each in a copy of its own. So one look of a person can settle them.
        self.s.tries = list(dict.fromkeys(k for _, end, *_ in tries if len(end) == 1 and (k := end[0]["press"].get("key"))))
        while tries and not best:
            # A key that is only a guess waits until all that the program itself showed has failed. So nobody is asked about it before.
            known = [t for t in tries if t[0] not in LAST_KEYS]
            now = (known or tries)[:AT_ONCE]
            some = self.each([(self.try_ending, t, self.base) for t in now])
            tries = [t for t in tries if t not in now]
            self.tried_ends += some
            best = [g for g in some if g["landed"]]
            # Two rows can be our own fault: a key after the save made the second one. Then fewer keys get a try in fresh copies.
            for g in some if not best else []:
                if g["rows"] > 1 and not g["name"].count(", cut to "):
                    tries = self.cuts(g["one"]) + tries
        self.s.tries = ()
        for g in self.tried_ends:
            n, of = self.held(g)
            two = f"{g['rows']} living rows, so keys after the save made one too many"
            self.say(f"ending {g['name']}: {f'a living row with {'all' if n == of else 'only'} {n} of {of} values' if n else two if g['rows'] > 1 else 'no record'}" + (f" ({g['stop']})" if g["stop"] else ""))
        if not best:
            asked = [g["open"] for g in self.tried_ends if g["open"]]
            look = self.brain("look", frame=self.form, table=self.s.table)
            keys = [k["word"] + " = " + k["key"] for k in look["keys"] if k["key"] not in {d["key"] for d in look["danger"]}]
            which = ask.question("save", keys if len(keys) > 1 else [], [b["key"] for b in self.boxes])
            two = any(g["rows"] > 1 for g in self.tried_ends)
            raise NotLearned("every ending that saved also made a second living row" if two else "no ending that we may press left a living record", [{**o, "settles": which["settles"] + ["the question"]} for o in asked] or [which])
        self.good = self.uncut = max(best, key=lambda g: (not g["stop"], len(g["landed"]["found"])))
        self.file = self.good["landed"]["file"]
        self.shorten()

    def held(self, g):
        """How many of the typed values the new row holds, and how many were typed. Only all of them are a record. A row with some of them
        helps to find the way, and the checker decides later."""
        return len(g["landed"]["found"]) if g["landed"] else 0, sum(bool(v) for v in g["values"].values())

    def ending(self, g):
        """What the report says about one tried ending."""
        n, of = self.held(g)
        return dict(name=g["name"], record=n == of > 0, values=[n, of], rows=g["rows"], stop=g["stop"])

    def with_values(self, records):
        """Runs each record with the shortest ending. The ending was cut with one record, so where another record does not land,
        the uncut ending gets the same record. When that one lands, the cut was too short, and the uncut ending is used from then on."""
        got = self.each([(self.try_ending, self.good["one"], v) for v in records])
        self.learn_answers(got)
        lost = [i for i, g in enumerate(got) if not g["landed"]]
        if self.good["one"][1] == self.uncut["one"][1] or not lost:
            return got
        for i, g in zip(lost, self.each([(self.try_ending, self.uncut["one"], records[i]) for i in lost])):
            if g["landed"]:
                if self.good["one"][1] != self.uncut["one"][1]:
                    self.say("the short ending does not save every record, so the uncut one stays")
                    self.good = self.uncut
                got[i] = g
        return got

    def shorten(self):
        """Take one key away at a time, as long as the same record still lands."""
        name, end, after, leave = self.good["one"]
        found = len(self.good["landed"]["found"])
        fine = lambda g: g["landed"] and len(g["landed"]["found"]) >= found and not g["stop"] and not g["extra"]
        for _ in range(8):
            less = [(name, end, after, leave[:-1])] if leave else []
            less += [(name, end[:i] + end[i + 1 :], after, leave) for i in range(len(end)) if len(end) > 1]
            less += [(name, end, after[:i] + after[i + 1 :], leave) for i in range(len(after))]
            got = [g for g in self.each([(self.try_ending, x, self.base) for x in less]) if fine(g)]
            # Two copies must agree before a key goes: once can be luck.
            again = self.try_ending(got[0]["one"], self.base) if got else None
            if not again or not fine(again):
                break
            self.good = again
            name, end, after, leave = again["one"]
        keys = lambda steps: " ".join(s["press"].get("key") or "=" + s["press"]["text"] for s in steps)
        self.say(f"the shortest ending that still saves: {keys(end)}, answers {len(after)}, then {keys(leave) or 'nothing'}")

    def end_again(self):
        """The ending once more, after a box was left alone. The first words that it waits for can belong to that box and never come again."""
        name, end, after, leave = self.good["one"]
        bare = [{k: v for k, v in end[0].items() if k != "waitFor"}, *end[1:]]
        for keys in [end, bare] if bare != end else [end]:
            self.good = self.uncut = self.try_ending((name, keys, after, leave), self.base)
            if self.good["landed"] and not self.good["stop"]:
                return
        raise NotLearned("the record does not land when such a box is left alone")

    # ---- 5. one box at a time ----
    def learn_answers(self, got):
        """Other values can bring another question. What was answered on the way to a record belongs to the map from now on, and what
        only a person can answer is kept for the report."""
        for g in got:
            self.asked += [g["open"]] if g["open"] and g["open"] not in self.asked else []
            for what, words, keys in g["extra"] if g["landed"] else []:
                name, end, after, leave = self.good["one"]
                if what == "question" and words not in [a["whenShown"] for a in after]:
                    new = after + [dict(whenShown=words, press=[press_of(k) for k in keys])]
                    self.good = dict(self.good, one=(name, end, new, leave), plan=self.plan(end, new, leave))
                    self.say(f"another question on the way: {words}")

    def one_by_one(self):
        file = self.file
        other = [self.record(2, only=b["key"]) for b in self.boxes]
        a, b, *rest = self.with_values([self.base, self.base, *other])
        if not (a["landed"] and b["landed"]):
            raise NotLearned("the same keys saved once and not again")
        self.pair = a, b
        changed = [(x["key"], g["after"], g["landed"]["row"]) for x, g, v in zip(self.boxes, rest, other) if g["landed"] and self.base[x["key"]] != v[x["key"]]]
        self.causes = self.brain("causes", table=self.s.table, file=file, row=a["landed"]["row"], one=a["after"], two=b["after"], changed=changed)
        used = set()
        for x, g in zip(self.boxes, rest):
            by = self.causes["byBox"].get(x["key"])
            holds = [c for c in (g if by is not None else a)["landed"]["found"].get(x["key"], []) if c not in used]
            both = [c for c in by or [] if c in holds]
            if both:
                x["column"], x["proof"] = both[0], "changed when only this box changed, and holds what was typed"
            elif by is None and len(holds) == 1:
                x["column"], x["proof"] = holds[0], "holds what was typed, and no other column does. This box could not be changed alone"
            else:
                x["column"], x["proof"] = None, f"changed {by or 'nothing'}, and no column of these holds what was typed"
            used.add(x["column"])
        idle = [i for i, x in enumerate(self.boxes) if x["whose"] == "letter" and not (x["column"] and self.w.known[tuple(x["at"])]["stays"])]
        if idle and len(idle) < len(self.boxes):
            # The box took one letter, only because it had to take something. The letter went nowhere, or the box shows other words
            # than were typed, so nobody could see again what was typed. Nobody types there.
            for i in reversed(idle):
                x = self.boxes.pop(i)
                self.names.pop(i)
                self.kept_boxes.append(tuple(x["at"]))
                self.w.known[tuple(x["at"])]["shown"] = ""
                self.say(f"the box {x['key']} does not keep or show what is typed, so it is left alone")
            self.base = self.record(1)
            self.end_again()
            return self.one_by_one()
        self.columns = self.brain("columns", folder=a["after"], table=self.s.table, file=file, row=a["landed"]["row"], typed=[b["column"] for b in self.boxes if b["column"]])
        self.kinds = {c["name"]: c for c in self.columns["columns"]}
        if self.told_columns():
            return self.one_by_one()
        self.say(f"columns: {sum(bool(b['column']) for b in self.boxes)} of {len(self.boxes)} boxes, {len(self.causes['noise'])} columns change by themselves")
        for x in self.boxes:
            c = self.kinds.get(x["column"] or "")
            if c and x["guess"]["kind"] in ("text", "digits") and not x["guess"].get("mask") and number(c):
                x["guess"] = dict(x["guess"], kind="number", places=c["places"])
        self.choices()
        self.short_lists()
        self.empties()
        self.prove_letters()

    def told_columns(self):
        """A person said where the program keeps a box. The column is only a claim: each test record still has to show it in the file.
        True: a box is left alone from now on, so the record has to be made again."""
        for x in [x for x in self.boxes if not x["column"]]:
            name = self.said("column", box=x["key"])
            if name is None:
                continue
            if name.lower() == ask.NOWHERE:
                i = self.boxes.index(x)
                self.boxes.pop(i), self.names.pop(i)
                self.kept_boxes.append(tuple(x["at"]))
                self.w.known[tuple(x["at"])]["shown"] = ""
                self.say(f"the box {x['key']} is left alone, because a person said that the program keeps it nowhere")
                self.base = self.record(1)
                self.good = self.uncut = self.try_ending(self.good["one"], self.base)
                if not self.good["landed"]:
                    raise NotLearned("the record does not land when that box is left alone")
                return True
            column = next((c for c in self.kinds if c.upper() == name.upper()), None)
            if column is None or any(o["column"] == column for o in self.boxes):
                raise NotLearned(f"the column that a person named for {x['key']} is not in the file, or it belongs to another box")
            x["column"], x["proof"] = column, "a person said so"
        return False

    def prove_letters(self):
        """Only a letter that we typed, saw in the box and found in the file may ever be typed for a person."""
        # Not a box of one letter: that is a choice, and a letter that it refuses would lose the whole record.
        places = [x for x in self.boxes if x["column"] and x["at"][2] > 1 and x["whose"] == "ours" and not x.get("choices") and x["guess"]["kind"] == "text" and not x["guess"].get("mask") and self.kinds[x["column"]]["type"] in ("C", "text", "text-nul", "text-len")]
        room = lambda x: min(x["at"][2], self.kinds[x["column"]]["len"] - (self.kinds[x["column"]]["type"] == "text-len"))
        letters = "".join(bytes([b]).decode(f"cp{self.a.letters}", "ignore") for b in (*range(33, 127), *range(128, 176), *range(224, 255)))
        # Letters and digits before marks: on some keyboards ^ or ~ swallows the letter after it. Boxes that make capitals come last.
        proven, rest, self.proven = set(), sorted((x for x in letters if x.isprintable()), key=lambda x: not x.isalnum()), ""
        places.sort(key=lambda x: (x["capitals"], -room(x)))
        if not places:
            # A form with only numbers and dates: what was typed there, shown as typed, and found in the file.
            some = [self.record(n) for n in range(21, 27)]
            for v, g in [(self.base, self.pair[0]), *zip(some, self.with_values(some))]:
                for x in self.boxes if g["landed"] else []:
                    if x["column"] in g["landed"]["found"].get(x["key"], []) and g["shown"].get(tuple(x["at"]), "").strip() == v[x["key"]]:
                        proven |= set(v[x["key"]])
        odd = set()  # (box, letter): the text stopped at it, because the box did not show it as typed
        for turn, size in enumerate((99, 99, 8, 8, 3, 3)):
            # One box in each copy gets them, and each turn it is another box: one that drops a letter must not hide the others.
            x = places[turn % len(places)] if places else None
            jobs, left = [], [a for a in rest if x and (x["key"], a) not in odd]
            while left and len(jobs) < 2 * AT_ONCE:
                n = min(size, room(x))
                jobs.append({x["key"]: "".join(left[:n])})
                left = left[n:]
            if not jobs:
                if not rest or not places:
                    break
                continue  # this box takes none of them, and the next one may
            # The first plain record counts too: its values hold the space between two words.
            for job, g in [({}, self.pair[0]), *zip(jobs, self.with_values([{**self.base, **job} for job in jobs]))]:
                row = self.my_row(g)
                odd |= {(key, g["sent"][key]) for key in job if g["stop"] and g["at_box"] == key and g["sent"].get(key)}
                for x in places:
                    typed, shown = job.get(x["key"], self.base[x["key"]]), g["shown"].get(tuple(x["at"]), "")
                    proven |= {a for a, b, c in zip(typed, row.get(x["column"], ""), shown) if a == b == c}
            rest = [x for x in rest if x not in proven]
        self.proven = "".join(sorted(proven))
        self.say(f"letters that were typed, shown and stored: {len(self.proven)}")

    def my_row(self, g):
        """The values of the row that this copy made. The Rust side refuses a row that was there before."""
        if not g["after"]:
            return {}
        new = [r for r in self.rows(g["after"], {}) if r["alive"] == 1 and r["oldRowsSame"]]
        return self.brain("mine", before=self.s.home, after=g["after"], table=self.s.table, file=self.file, row=new[0]["row"])["values"] if new else {}

    def choices(self):
        """A box for one letter: which letters does it take? Q and Z are the control."""
        todo = [(x, v) for x in self.boxes if x["whose"] == "letter" and x["at"][2] == 1 for v in dict.fromkeys([x["first"], *"SNYXMFQZ"])]
        got = self.with_values([{**self.base, x["key"]: v} for x, v in todo])
        for x in self.boxes:
            good = [(v, g["stays"]) for (y, v), g in zip(todo, got) if y is x and g["landed"] and not g["stop"] and x["column"] in g["landed"]["found"].get(x["key"], [])]
            took = [v for v, _ in good]
            if took and not {"Q", "Z"} <= set(took):
                x["took"] = x["choices"] = took
                self.say(f"the box {x['key']} takes {' '.join(took)}")
                more = [(v, words) for v, words in good if words]
                if more and len(more) < len(good):
                    # The map fills one form. A letter that goes on in another window would leave that window open and say nothing.
                    x["choices"] = [v for v, words in good if not words]
                    x["further"] = "; ".join(f"{v} goes on in {words} after the save, and this form does not fill that" for v, words in more)
                    self.base = {**self.base, x["key"]: x["choices"][0]}
                    self.say(f"the box {x['key']} gets only {' '.join(x['choices'])}: {x['further']}")
        if any(self.pair[0]["values"][x["key"]] != self.base[x["key"]] for x in self.boxes):
            # The map does not allow the first records any more, and the checker would rightly refuse them.
            self.pair = tuple(self.with_values([self.base, self.base]))
            if not all(g["landed"] and not g["stop"] for g in self.pair):
                raise NotLearned("the record does not land with the letters that the map offers")

    def short_lists(self):
        """A box of one to three letters often takes only what the program has in a list, like the states of a country. Which of our
        values does it take? The tests use only these, and the form says so."""
        todo = [(x, v) for x in self.boxes if x["whose"] == "ours" and x["guess"]["kind"] == "text" and x["at"][2] <= 3 and x["column"] for v in dict.fromkeys(self.value(x, n) for n in range(1, 11))]
        got = self.with_values([{**self.base, x["key"]: v} for x, v in todo])
        for x in self.boxes:
            all = [v for y, v in todo if y is x]
            took = [v for (y, v), g in zip(todo, got) if y is x and g["landed"] and not g["stop"] and x["column"] in g["landed"]["found"].get(x["key"], [])]
            if took and len(took) < len(all):
                x["pool"] = took
                self.say(f"the box {x['key']} refused {len(all) - len(took)} of {len(all)} values")

    def empties(self):
        """Leave one box empty in each copy. It may stay empty when its own column is empty then, and every other box still stands in its own
        column. A number is stored as 0, so it stays a box that must be filled."""
        todo = [x for x in self.boxes if x["column"]]
        got = self.with_values([{**self.base, x["key"]: ""} for x in todo])
        for x, g in zip(todo, got):
            found, row = g["landed"]["found"] if g["landed"] else {}, self.my_row(g)
            others = all(y["column"] in found.get(y["key"], []) for y in todo if y is not x and self.base[y["key"]])
            x["required"] = not (g["landed"] and not g["stop"] and others and not row.get(x["column"], "?").strip() and not number(self.kinds[x["column"]]))

    # ---- 6. the map, and a new start ----
    def opened(self):
        """The form as it stands right after the path: what the title and the print are taken from."""

        def one(out):
            try:
                with Copy(self.s, out) as c:
                    c.saves = False
                    c.open()
                    c.add()
                    return c.f
            except (Stuck, Danger, Gone) as e:
                self.say(f"a copy that only opened the form: {e}")
                return e

        why = "two copies never opened the same form"
        for _ in range(3):
            a, b = self.each([(one, self.new("form")) for _ in range(2)])
            if broke := next((x for x in (a, b) if isinstance(x, Exception)), None):
                why = f"the form does not open again: {broke}"
                continue
            differ = {i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y}
            if len(differ) <= CLOCK:
                break
        else:
            raise NotLearned(why)
        self.s.idle = sorted(set(self.s.idle) | differ)
        self.form_opened = a
        self.title = self.brain("title", frame=a, table=self.s.table, first=self.boxes[0]["at"], covered=[b["at"] for b in self.boxes] + self.kept_boxes)["title"]

    def build(self, open_row):
        lost = [x["key"] for x in self.boxes if not x["column"]]
        if lost:
            raise NotLearned(f"no column is proven for: {', '.join(lost)}", [ask.question("column", settles=[k], box=k) for k in lost])
        seen_boxes = []
        for x in self.boxes:
            g, day = x["guess"], self.kinds[x["column"]]["type"] == "D"
            if day and g.get("mark", "/") != "/":
                raise NotLearned(f"the box {x['key']} wants a date with '{g['mark']}' between its parts, and a map and the checker know only '/'")
            seen_boxes.append(dict(at=x["at"], column=x["column"], required=x["required"], capitals=x["capitals"], mask=g.get("mask"), choices=x.get("choices"), places=None,
                                   date=["mdy" if x["how"] == 1 else "dmy", g.get("yearDigits", 2)] if day else None,
                                   hint=f"like {self.base[x['key']]}" if day else "It must be one that the program knows already" if x["whose"] == "borrowed" or x.get("pool") else None))
        plan, frame = self.good["plan"], self.form_opened
        covered = [x["at"] for x in self.boxes] + plan["maskedCells"]
        title = self.brain_new("title", frame=frame, table=self.s.table, first=self.boxes[0]["at"], covered=covered)["title"]
        if not title:
            raise NotLearned("no title stands over the form")
        if not self.columns["key"]:
            raise NotLearned("no column names one row alone")
        look = self.brain_new("look", frame=frame, table=self.s.table)
        fixed = [list(line.ljust(80)) for line in look["lines"]]
        for r, c, n in covered:
            fixed[r][c : c + n] = " " * n
        fixed = ["".join(line) for line in fixed]
        if self.private.clean(fixed) != fixed:
            raise NotLearned("a text that a person typed, or an old value of the shop, stands among the fixed words of the form, so the map would hold it")
        danger = [dict(label=k["word"], press=dict(key=k["key"])) for k in look["danger"] if k["key"] not in ("F11", "F12")]
        name = f"{self.a.id}-{self.a.form}"
        seen = dict(formId=name, formName=self.a.name or title["text"], programId=self.a.id, language=self.a.language, table=self.s.table, tableProof=self.table_proof, keyboard=self.s.conf.get("keyboard_layout", "us"),
                    evidenceId=f"learner-{name}", provenLetters=self.proven, startKeys=self.start_steps, pathKeys=self.menu_steps, boxes=seen_boxes, names=self.names, endKeys=plan["endKeys"], leaveKeys=plan["leaveKeys"],
                    afterSaveAnswers=plan["afterSaveAnswers"], title=title, screenPrint=self.brain_new("print", frame=frame, table=self.s.table, holes=covered)["print"], maskedCells=plan["maskedCells"], file=self.file,
                    keyColumn=self.columns["key"], openRow=open_row, dangerKeys=danger)
        built = self.brain_new("build", seen=seen, before=self.s.home, afters=[g["after"] for g in (*self.pair, self.good)])
        if built["problems"]:
            raise NotLearned("the map breaks a rule of the contract: " + "; ".join(built["problems"]))
        return built

    def key_of(self, m, values):
        return values.get(next((x["key"] for x in m["boxes"] if x["column"] == m["keyColumn"]), None))

    def reopen(self):
        """How the program shows a record again. The person's keys first, then ways that need no knowledge."""
        path = self.menu_steps[: self.path - self.split]
        ways = self.cut_ways() + ([("the keys that a person gave", dict(by="key", keys=steps_of(self.a.show)))] if self.a.show else [])
        ways += [("its key in the first box", dict(by="key", keys=path)), ("End", dict(by="last", keys=path + steps_of(["End"]))), ("PageDown", dict(by="last", keys=path + steps_of(["PageDown"]))),
                 ("PageUp", dict(by="last", keys=path + steps_of(["PageUp"]))), ("the form as it opens", dict(by="last", keys=path))]
        ways = [w for w in ways if w[1]["keys"]]
        boxes = {x["key"] for x in self.boxes}
        strange = [k for k in asks_for(steps_of(self.a.show)) if k not in boxes]
        if strange:
            raise NotLearned(f"the way to a record needs {', '.join(strange)}, and the form has only these boxes: {', '.join(sorted(boxes))}", [self.show_question()])
        after, self.other = self.pair[0]["after"], None
        boxed = any(x["column"] == self.columns["key"] for x in self.boxes)
        # Two more records, each on top of the one before: one name sorts last, one sorts first. A program that opens on the first or the last
        # name of its list does not open on the last record. When the program gives the number itself, only a second record shows where it stands.
        more = []

        def record_at(n):
            if n == len(more):
                under, values = more[-1][2]["after"] if more else after, at_the_end(self.record(9 + n), self.boxes, ("ZZ", "AA")[n])
                more.append((under, values, type_record(self.setup(folder=str(under)), self.good["plan"], values, self.new("second"), loose=True)))
            return more[n]

        if not boxed:
            _, two_values, second = record_at(0)

        def one(way, out):
            if way["by"] == "key" and not boxed:
                way["by"] = "last"  # the program gives that number itself, so no box holds it
            built = self.build(way)
            m = built["map"]
            got = open_again(self.setup(folder=str(after)), m, self.base, out, self.form_opened)
            if not boxed and second["after"]:
                two = open_again(self.setup(folder=str(second["after"])), m, two_values, self.new("second-again"), self.form_opened)
                self.other = two["run"] and [after, second["after"], two["run"]["last"]]
            said = self.proof(m, self.base, self.pair[0], got)
            good = said["state"] != "notSaved" and said["openedAgain"]
            if good and way["by"] != "last" and not got["typed"]:
                way["by"] = "last"
                way.pop("column", None)  # nobody asked for a key on this way, so it shows the last record
                built = self.build(way)
            for n in (0, 1) if good and boxed and way["by"] == "last" else ():
                under, values, made = record_at(n)
                if not made["after"] or made["stop"]:
                    return f"another record could not be looked at: {made['stop'] or 'it was not saved'}"
                again = open_again(self.setup(folder=str(made["after"])), built["map"], values, self.new("second-again"), self.form_opened)
                shown = self.proof(built["map"], values, made, again, before=under)
                if shown["state"] == "notSaved" or not shown["openedAgain"]:
                    return "it showed the first record, and not a later one whose name stands at another place of the alphabet"
            return built if good else (got["stop"] or said["why"])

        self.reopens = []
        for name, way in ways:
            self.s.given_row = len(way["keys"]) if name.startswith("the keys that a person gave") else len(path)
            # one after the other, so nobody is asked about a key that is not needed
            got = one(way, self.new("reopen"))
            good = isinstance(got, dict)
            self.reopens.append((name, good, None if good else got))
            self.say(f"see it again by {name}: {'yes' if good else got}")
            if good:
                return got
        raise NotLearned("the record is in the file, but after a new start no screen showed all its values in the places of the form", [self.show_question()])

    def cut_ways(self):
        """A way that types the value of one box at its end. The driver of the cloud does that by itself: it goes to the place, types the
        value of the box, and presses Enter when the record is not there yet. So these keys do not belong in the map."""
        steps = steps_of(self.a.show)
        typed = [(n, asks_for([s])[0]) for n, s in enumerate(steps) if asks_for([s])]
        box = next((x for x in self.boxes if len(typed) == 1 and x["key"] == typed[0][1]), None)
        if not box or not typed[0][0] or steps[typed[0][0] + 1 :] not in ([], steps_of(["Enter"])):
            return []
        by = dict(by="key") if box["column"] == self.columns["key"] else dict(by="column", column=box["column"])
        return [("the keys that a person gave, up to the box " + box["key"], dict(by, keys=steps[: typed[0][0]]))]

    def fill_words(self, built):
        """The words in front of each key, from two more proven records. The driver of the cloud needs them in front of the first key of
        each row. In front of the others they only make it safer. Words that stand there once and not again are no words to wait for."""
        m, records = built["map"], [self.record(s) for s in (17, 18)]

        def one(values):
            made = type_record(self.s, m, values, self.new("words"), check=True)
            again = open_again(self.setup(folder=str(made["after"])), m, values, self.new("words-again"), self.form_opened) if made["after"] and not made["stop"] else None
            good = again and again["run"] and self.proof(m, values, made, again)
            return dict(before=(made["before"], again["before"]), last=made["run"]["last"], asked_on=made["asked_on"]) if good and good["state"] != "notSaved" and good["openedAgain"] else None

        got = self.each([(one, v) for v in records])
        if all(got):
            values = [v for r in records for v in r.values()]
            boxes = [b["at"] for b in m["boxes"]]
            for run, names in enumerate((("startKeys", "pathKeys", "endKeys", "leaveKeys"), ("openRow",))):
                rows = list(zip(*(g["before"][run] for g in got)))  # the same key in each record
                for i, same in enumerate(rows):
                    name, n, _ = same[0]
                    if name not in names or len({s[:2] for s in same}) > 1:
                        continue
                    step = (m["openRow"]["keys"] if name == "openRow" else m[name])[n]
                    self.shown_text(step, [s[2] for s in same])
                    if "waitFor" in step:
                        continue
                    frames = lambda at: [s[2] for s in rows[at]]
                    last = name == "endKeys" and next((k for k in range(i + 1, len(rows)) if rows[k][0][0] != name), None)
                    gone = (frames(last) if last else [g["last"] for g in got]) if name == "endKeys" else []
                    words = self.words(dict(on=frames(i), before=frames(i - 1) if i else [], gone=gone, boxes=boxes, title=m["expectTitle"]), also=values, old=n == 0)
                    if words:
                        step["waitFor"] = words
            self.question_lines(m, got, values)
        return built

    def question_lines(self, m, got, values):
        """The line on which a question stands, for the driver of the cloud: a program often wipes it after the answer. Only when the program
        showed it on one row, in every record the same. A question in a window gets none."""
        holes = [b["at"] for b in m["boxes"]] + m["maskedCells"]
        asked = [(a, a["whenShown"], [[f for words, f in g["asked_on"] if words == a["whenShown"]] for g in got]) for a in m["afterSaveAnswers"]]
        asked += [(s, s["waitFor"], [[f for name, i, f in g["before"][0] if (name, i) == ("endKeys", n)] for g in got]) for n, s in enumerate(m["endKeys"]) if s.get("waitFor")]
        for to, cue, frames in asked:
            line = all(frames) and self.brain("line", form=self.form_opened, on=[f for some in frames for f in some], cue=cue, holes=holes, table=self.s.table)["line"]
            if line and self.sayable(line["text"], values):
                to["line"] = line

    def sayable(self, text, also=()):
        """Is this no text of a person, no value of the shop and nothing that we typed?"""
        typed = [bare(v) for v in self.texts.values() if len(v) > 1] + [bare(v) for v in also if len(bare(v)) > 2]
        return not any(t and t in bare(text) for t in typed) and not self.old([text])[0] and self.private.clean([text]) == [text]

    def shown_text(self, step, frames):
        """One letter that the menu itself shows is no secret, also on the way back to a record."""
        text = step["press"].get("text", "")
        if BOX.fullmatch(text) and text[1:-1] in self.texts:
            shown = {self.shown_choice("=" + text, f) for f in frames}
            if shown == {"=" + self.texts[text[1:-1]]}:
                step["press"] = dict(text=self.texts[text[1:-1]])

    def proof(self, m, values, made, again=None, bad=None, before=None):
        """The one proof, from raw things: the files before and after, every screen with the key that went in on it, and where each letter
        came from."""
        seen = [again["run"], self.form_opened] if again and again["run"] else None
        return self.brain_new("proof", map=m, before=before or self.s.home, after=made["after"], asked=values, run=made["run"], again=seen, other=self.other, bad=bad and [bad, self.visit])

    def show_question(self):
        return ask.question("show", settles=["the second look at every record"])

    def brain_new(self, op, **more):
        """A Rust side of its own, for work in several threads."""
        b = Brain()
        try:
            return b(op, **more)
        finally:
            b.close()

    # ---- 7. the test that decides ----
    def test(self, built):
        m = built["map"]
        self.shas = {name: digest(built[name]) for name in ("form", "map")}
        sha = self.shas["map"]

        def one(part, values):
            made = type_record(self.s, m, values, self.new(part), check=True)
            again = None
            if made["after"] and not made["stop"]:
                again = open_again(self.setup(folder=str(made["after"])), m, values, self.new(part + "-again"), self.form_opened)
            box = self.bad_note["box"] if part == "bad" else None
            said = self.proof(m, values, made, again, box) if made["after"] else dict(state="notSaved", openedAgain=False, fate=box and "cannot_say")
            return dict(part=part, values=values, map=sha, state=said["state"], openedAgain=said["openedAgain"], fate=said["fate"],
                        why=made["stop"] or again and again["stop"] or said.get("why"), said=said, made=made)

        tries = [("test", self.record(s)) for s in range(11, 16)]
        bad, self.bad_note = self.bad_record()
        got = self.each([(one, *t) for t in tries + ([("bad", bad)] if bad else [])])
        keys = {tuple(x["at"][:2]): x["key"] for x in self.boxes}  # where a box begins: its width was not always known
        before = [{at[:2]: text for at, text in seen.items()} for seen in list(self.s.seen)]  # every copy so far, the walks too
        earlier = [{key: seen.get(at, "") for at, key in keys.items()} for seen in before]
        # Made only now, after the map is fixed and the test records are done.
        got += self.each([(one, "unseen", self.record(s)) for s in range(self.a.unseen, self.a.unseen + 5)])
        for g in got:
            good = g["state"] != "notSaved" and g["openedAgain"]
            self.say(f"the wrong value: {FATES[g['fate']]}" if g["part"] == "bad" else f"{g['part']}: {'found and seen again' if good else f'not saved ({g['why']})'}")
        self.tries = got
        self.verdict = self.brain("publish", tries=[{k: g[k] for k in ("part", "values", "map", "state", "openedAgain", "fate")} for g in got], earlier=earlier)

    def bad_record(self):
        for x in self.boxes:
            g = {k: v for k, v in x["guess"].items() if k != "mask"}
            got = self.brain("bad", want={**g, "choices": x.get("took", [])})["bad"]
            if got:
                return {**self.record(16), x["key"]: got[0]}, dict(box=x["key"], what=got[1])
        return None, None

    def letters(self):
        got = self.found_table = self.brain("letter_table", folder=self.s.home, help=[], screens=[self.first_form["cells"]])
        if got.get("proven") not in (None, self.s.table) and not self.answers["letters"]:
            raise NotLearned(f"the words of the files say {got['proven']}, and a person said {self.s.table}",
                             [ask.question("letters", [got["proven"], self.s.table], ["all letters"])])
        proven = got.get("proven") == self.s.table
        self.table_proof = "words" if proven else "person"
        self.say(f"letters: {self.s.table}, {'proven by words in the files' if proven else 'named by a person'}")

    def go(self):
        self.unchanged()
        self.letters()
        self.walk()
        self.draft()
        self.find_end()
        self.opened()
        self.one_by_one()
        built = self.fill_words(self.reopen())
        self.test(built)
        return built

    # ---- what is left behind ----
    def report(self, built, fail):
        a, get = self.a, lambda name, default=None: getattr(self, name, default)
        mine = [x for x in get("boxes", [])]
        boxes = [{k: x.get(k) for k in ("key", "at", "whose", "column", "proof", "required", "choices", "further", "pool", "capitals")}
                 | dict(kind=x["guess"]["kind"], mask=x["guess"].get("mask"), first=None if x["whose"] == "borrowed" else x["first"], firstLength=len(x["first"])) for x in mine]
        by_itself = self.filled_by_program() if get("columns") else {}
        under = self.brain("understood", folder=self.pair[0]["after"], table=self.s.table, file=self.file, known=sorted({x["column"] for x in mine if x["column"]} | set(by_itself))) if get("columns") else None
        verdict, waiting = get("verdict"), self.s.allowed.waiting()
        one = self.brain("question", open=[*(fail.open if fail else []), *self.asked])["ask"]
        if waiting and not (verdict and verdict["published"]):
            one = ask.question("allow", waiting, ["how to go on on these screens"])
        tries = []
        for g in get("tries", []):
            differ = g["said"].get("differences", [])
            there = g["state"] != "notSaved" and g["openedAgain"]
            tries.append(dict({k: g[k] for k in ("part", "state", "openedAgain", "fate")}, why=None if there else g["why"], differences=differ, shownAt=g["said"].get("shownAt"), undated=g["said"].get("undated", []) if there else [], notRead=g["said"].get("notRead", []) if there else [], changes=[[f, g["made"]["keys"] - k] for f, k in g["made"]["changes"]]))
        return dict(private=PRIVATE, program=a.id, form=a.form, published=bool(verdict and verdict["published"]), why=str(fail) if fail else "; ".join(verdict["why"]) or None, ask=one, verdict=verdict,
                    given=dict(run=a.run, letters=a.letters, conf=a.conf, start=a.start, menu=a.menu, show=a.show, texts=sorted(self.texts),
                       answers=self.s.told, allowed=self.s.allowed.count(), names=bool(a.fixes), layout=bool(a.layout)),
                    boxes=boxes, leftAlone=[list(b) for b in get("kept_boxes", [])], filledByProgram=by_itself, noise=sorted(get("causes", {}).get("noise", [])),
                    stoppedAt=get("end"), refusedValues={str(list(at)): len(what) for at, what in (self.w.broke if get("w") else {}).items()},
                    endings=[self.ending(g) for g in get("tried_ends", [])], reopen=[dict(way=n, worked=g, why=w) for n, g, w in get("reopens", [])],
                    badRecord=get("bad_note"), tries=tries, understood=under, letterTable=get("found_table"), shas=get("shas"), ownFiles=get("own_files", []), copies=self.copies,
                    longestGapMs=round(1000 * max(self.s.gaps, default=0.0), 2),
                    seconds=round(time.time() - self.t0), staged=dict(files=len(self.given), sha=hashlib.sha256(json.dumps(self.given, sort_keys=True).encode()).hexdigest(), answerFiles=sum(pathlib.Path(f).name.lower() in ANSWERS for f in self.given)),
                    made=datetime.date.today().isoformat())

    def filled_by_program(self):
        """Columns that no box fills and that we can explain: they hold what a box showed that the program filled in itself."""
        shown = {str(list(b)): self.w.known[b]["shown"].strip() for b in self.kept_boxes if self.w.known[b]["shown"].strip()}
        rows = self.rows(self.pair[0]["after"], shown) if shown else []
        mine, got = {x["column"] for x in self.boxes}, {}
        for at, columns in next((r["found"] for r in rows), {}).items():
            free = [c for c in columns if c not in mine]
            if len(free) == 1:
                got[free[0]] = at
        return got


# What we can say about the wrong value.
FATES = dict(refused="refused, no file changed", cannot_say="we could not tell")


def page(r, form, cloud=None):
    """The plain page for a person. `cloud`: what learn/ready.py found out."""
    lines = [r["private"], "", f"# {form['name'] if form else r['program']}", "", "Published: the form may be used." if r["published"] else f"Not published: {r['why']}.", ""]
    if r["published"]:
        lines += [f"The cloud typist can use this map. Tried with its commit {cloud['driver']}, one record that sorts first and one that sorts last." if cloud and cloud["usable"]
                  else f"Learned, not usable with the cloud typist yet: {cloud['why'] if cloud else 'nobody has tried it, learn/ready.py does'}.", ""]
    if r["ask"]:
        lines += [f"One question: {r['ask']['question']}", "", *[f"- {a}" for a in r["ask"]["answers"]], ""]
    if form:
        lines += ["| Box | Old label | Kind | Limit | Must be filled |", "|---|---|---|---|---|"]
        for f in form["fields"]:
            b = f["box"]
            limit = " ".join(b["choices"]) if b.get("choices") else f"{b['maxBytes']} letters" + (f", pattern {b['mask']}" if b.get("mask") else "")
            lines.append(f"| {f['label']} | {f['oldLabel']} | {f['kind']} | {limit} | {'yes' if b['required'] else 'no'} |")
        lines.append("")
        lines += [f"The box {x['key']}: {x['further']}.\n" for x in r["boxes"] if x.get("further")]
    if r["understood"]:
        u = r["understood"]
        gaps = ", ".join(f"{g['at']} to {g['at'] + g['len'] - 1}" for g in u["unknown"]) or "none"
        lines += [f"We understand {u['bytes']} of {u['of']} bytes of this record. Unknown bytes: {gaps}.", ""]
    if r["tries"]:
        good = lambda p: f"{sum(t['state'] != "notSaved" and t['openedAgain'] for t in r['tries'] if t['part'] == p)} of {sum(t['part'] == p for t in r['tries'])}"
        lines += [f"Test records saved: {good('test')}. New records that the learner never saw: {good('unseen')}.", ""]
        old = sorted({f for t in r["tries"] for f in t.get("undated", [])})
        if old:
            lines += [f"Saved, but the date is not proven: the program writes it by itself into {', '.join(old)}, and nobody tells us the day of its clock.", ""]
        closed = sorted({f for t in r["tries"] for f in t.get("notRead", [])})
        if closed:
            lines += [f"The save also changed {', '.join(closed)}. Nobody has read these files as a whole, so nothing is proven about them.", ""]
        if r["badRecord"]:
            fate = next(t for t in r["tries"] if t["part"] == "bad")["fate"]
            lines += [f"A bad record ({r['badRecord']['what']}, in {r['badRecord']['box']}): {FATES[fate]}. This is a piece of information and no test of the form.", ""]
    n = r["given"]["allowed"]
    lines += [f"All of this was done on copies. By itself the learner pressed only the arrows and Tab, and typed its own letters into proven boxes. For other keys it asked {n['looks']} times, each time about one screen: {n['yes']} keys allowed, {n['no']} refused. {n['keysGiven']} answers came from an earlier run."]
    return "\n".join(lines) + "\n"


def main():
    p = Words(description="Learn one form of an old program.")
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--run", required=True, help="the lines that start it, with ; between them")
    p.add_argument("--id")
    p.add_argument("--form", default="new-record")
    p.add_argument("--name", help="a name for the form")
    p.add_argument("--language", default="en")
    p.add_argument("--letters", type=int, default=437, help="the letter table, like 860")
    p.add_argument("--conf", nargs="*", default=[], help="settings of the emulator, like keyboard_layout='po 860'")
    p.add_argument("--start", nargs="*", default=[], help="keys to the first menu. A name, or =text, or ask for a text that must not stand on the command line")
    p.add_argument("--menu", nargs="*", default=[], help="keys from there to the form")
    p.add_argument("--show", nargs="*", default=[], help="keys that show a saved record, when the learner asks for them. ={last-name} types what the record holds in the box last-name")
    p.add_argument("--texts", type=pathlib.Path, help="your own file with the texts for the keys called ask, one line for each: start-1=text. Without it the learner asks at the terminal")
    p.add_argument("--answer", nargs="*", default=[], help="the whole text of a question, as the report shows it, then = and the answer. Every question of the report can be answered like this")
    p.add_argument("--layout", type=pathlib.Path, help="how the records of a file that is not dBase are laid out. The learner never makes this up")
    p.add_argument("--allowed", type=pathlib.Path, help="the allowed.json of an earlier run. Its answers count for the same screens, and the report says how many they were")
    p.add_argument("--wait", type=float, default=0, help="seconds to wait for a yes or no in learn/allow.py, when nobody sits at the terminal")
    p.add_argument("--quiet", type=float, default=0.6, help="seconds a screen must stand still on the way to the form")
    p.add_argument("--fixes", type=pathlib.Path, help='a person\'s names: {"fixes": [{oldLabel, at, label}]}')
    p.add_argument("--unseen", type=int, default=0, help="where the last five records start. 0: a new place every time")
    p.add_argument("--out", type=pathlib.Path, required=True, help="the shop's own folder for the result. Never in the repo")
    p.add_argument("--work", type=pathlib.Path, help="where the copies go. Never into the repo")
    a = p.parse_args()
    a.again = False
    from_command(a)
    if a.allowed and not a.allowed.is_file():
        PLAIN.stop("there is no list of answers at the place that --allowed names")
    a.folder, a.out = a.folder.resolve(), a.out.resolve()
    os.umask(0o077)  # what is written here is for the shop alone: folders 0700, files 0600
    a.id = a.id or a.folder.name
    top = pathlib.Path(a.work or tempfile.gettempdir()).resolve()
    if REPO in (top, *top.parents) or REPO in a.out.parents:
        PLAIN.stop("the copies and the results are private to the shop, so they never go into the repo")
    if a.fixes is None and (a.out / "fixes.json").exists():
        a.fixes = a.out / "fixes.json"
    if a.layout:
        os.environ["LEARN_LAYOUTS"] = str(a.layout.resolve())
    sys.addaudithook(keep_away)
    private = Out(Brain)
    private.watch()
    while True:
        try:
            report = once(a, top, private)
            a.again = True  # the next try goes on with the answers of this one
        except ask.BadAnswer as e:
            private.stop(e)
        more = next_answer(report, a.answer)
        if not more:
            sys.exit(0 if report["published"] else 3)
        a.answer = [*a.answer, more]


def next_answer(report, given, at_terminal=ask.at_terminal):
    """The person at the terminal answers the one question, and the learner starts again with it. Asked twice means: the answer did
    not help, so it stops."""
    one = report["ask"]
    had = [g["question"] if isinstance(g, dict) else ask.told(g)["question"] for g in given]
    if report["published"] or not one or one["question"] in had:
        return None
    for _ in range(3):
        said = at_terminal(one)
        if not said:
            return None
        try:
            ask.check(one, said)
            return dict(question=one["question"], answer=said)
        except ask.BadAnswer as e:
            PLAIN.say(f"That is no answer that can be used: {e}.")
    return None


def once(given, top, private=None):
    """One whole attempt with what the person gave so far. Everything about it is new, so that nothing of an earlier attempt helps it."""
    a = argparse.Namespace(**vars(given))
    a.unseen = a.unseen or 1000 + int.from_bytes(os.urandom(2), "big")
    a.work = pathlib.Path(tempfile.mkdtemp(prefix=f"learn-{a.id}-", dir=top)).resolve()
    a.out.mkdir(parents=True, exist_ok=True)
    a.out.chmod(0o700)
    k = Learner(a, private)
    for path in k.s.allowed.old():
        k.say(f"an earlier learner wrote whole screens into {path}. A text that you typed can stand in it. Please delete it")
    built, fail = None, None
    try:
        built = k.go()
    except NotLearned as e:
        fail = e
        k.say(f"not learned: {e}")
    for f in a.out.iterdir():
        f.chmod(0o600)  # of an earlier run
    for name in ("form", "map", "records", "cloud"):
        (a.out / f"{name}.json").unlink(missing_ok=True)  # a map of an earlier run must not stand beside this report
    if built and k.verdict["published"]:  # a map that failed its test is no map
        try:
            write_tested(a.out, built, k.shas, k.private)
            # For learn/ready.py. A value of the shop stays out: only how to find it again stands here.
            borrowed = {b["key"]: dict(label=b["guess"]["label"], slots=b["at"][2], how=b["how"]) for b in k.boxes if b["whose"] == "borrowed"}
            tests = [{n: v for n, v in g["values"].items() if n not in borrowed} for g in k.tries if g["part"] == "test"]
            k.private.write(a.out / "records.json", dict(private=PRIVATE, map=k.shas["map"], borrowed=borrowed, records=tests))
        except NotLearned as e:
            built, fail, k.verdict = None, e, None
            k.say(f"not learned: {e}")
    report = k.private.clean(k.report(built, fail))  # the questions of the next round are made from it too
    k.private.write(a.out / "report.json", report)
    k.private.write(a.out / "page.md", page(report, built and built["form"]))
    k.say(f"{'published' if report['published'] else 'not published'}: {report['why'] or 'all tests passed'}. {k.copies} copies, {report['seconds']} seconds")
    k.private.say(a.work)
    k.pool.shutdown()
    k.brain.close()
    k.private.close()
    return report


if __name__ == "__main__":
    main()
