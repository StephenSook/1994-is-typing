"""Drafts a map of one form of an old program. A person has to check the map before a shop uses it. See docs/learner.md for the steps and the rules.

    ./scripts/learn <program folder> --run "PROGRAM.EXE" --menu Down Enter --out <folder>

Writes form.json, map.json, report.json and page.md, or says exactly why it could not. Nothing here knows a program:
what a person gave stands in the report, word for word.
"""
import argparse, concurrent.futures, datetime, hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile, time

import ask
from allow import Allowed
from fetch import fetch
from follow import asks_for, open_again, type_record
from one import LAST_KEYS, REPO, Asked, Brain, Copy, Danger, Gone, NotLearned, Stuck, bare, cells, placeholders
from out import PLAIN, Out, Private, Words, as_file
from walk import Walk

ANSWERS = {"map.json", "form.json", "corrections.json", "found.json", "manifest.json"}
PRIVATE = "Private to the shop. This can hold words from the shop's book. It stays in this folder."
AT_ONCE = 4  # emulators
CLOCK = 200  # more cells than this are no clock, but another screen
ROUNDS = 8  # copies that may get stuck before we give up
SEEDS = range(11, 21)  # the ten records that are typed with the finished map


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


def ours():
    """Our own commit, and whether the code was changed since."""
    git = lambda *a: subprocess.run(["git", *a], cwd=pathlib.Path(__file__).parent, capture_output=True, text=True).stdout.strip()
    return dict(commit=git("rev-parse", "HEAD"), changed=bool(git("status", "--porcelain", "--", ".", "../crates")))


def write_tested(out, built, shas, private=PLAIN):
    """Writes exactly the objects that the records were typed with. What stands in the files is read back and must have the same hash."""
    for name, sha in shas.items():
        if digest(built[name]) != sha:
            raise NotLearned(f"the {name} changed after the last record")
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
            raise NotLearned(f"the file of the {name} is not the one that the records were typed with")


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
        for real in self.texts.values():
            self.private.hold(real)
        self.brain, self.file = Brain(), None  # once it is known, every try is read from the file of the record and no other
        for name, real in self.texts.items():
            try:
                real.encode(f"cp{a.letters}")
            except UnicodeEncodeError:
                self.private.stop(f"{name} has a letter that is not in the table {a.letters}")
        home, encode = self.stage(), f"cp{a.letters}"
        self.s = argparse.Namespace(folder=str(home), home=str(home), lines=a.run.split(";"), number=a.letters, table=encode, conf=dict(x.split("=", 1) for x in a.conf), idle=[],
                                    start=a.start, menu=a.menu, quiet=a.quiet, seed=1, told=self.told, private=self.private, allowed=Allowed(self.private), visits=[], tries=(), gaps=[], secret=set(), texts=self.texts, byte=lambda ch: ch.encode(encode)[0])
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
        return self.brain("old", folder=self.s.home, table=self.s.table, texts=[t or "" for t in texts])

    # ---- 1. unchanged copies ----
    def visit(self, out, **more):
        """To the form and away again, with nothing typed, on a copy of its own. It notes all files at two moments: when the form stands, and
        after leaving."""
        with Copy(self.setup(**more), out) as c:
            c.open()
            idle, form = c.watch(), c.f
            stands = c.hands("contents")
            try:
                c.leave(["Esc", "Esc"])
            except Danger:
                pass
            return form, idle, c.keep()["changes"], [stands["now"], c.hands("contents")["now"]], stands["first"]

    def look_at(self, after, m, values, out):
        """Looks for a saved record after a new start on these files. No file may change. Only when the program writes files at each start, an
        empty visit goes before it from the same saved files, and the look may change a file only into exactly the same bytes."""
        visits = []
        if self.rewrites:
            if after not in self.controls:
                try:
                    self.controls[after] = self.visit(self.new("control"), folder=str(after))[3]
                except (Stuck, Danger, Gone) as e:
                    self.say(f"no empty visit on these files: {e}")
                    self.controls[after] = []
            visits = self.controls[after]
        return open_again(self.setup(folder=str(after), visits=visits), m, values, out, self.form_opened)

    def unchanged(self):
        try:
            for _ in range(3):
                a, b = self.each([(self.visit, self.new("unchanged")) for _ in range(2)])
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
        self.s.visits, self.rewrites, self.controls = a[3] + b[3], any(now != a[4] for now in a[3] + b[3]), {}  # from now on a copy that only looks ends at any other change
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
        fill = [b for b in boxes if known[b]["whose"] in ("ours", "letter", "borrowed")]
        self.kept_boxes = [b for b in boxes if b not in fill]
        self.names = self.brain("names", boxes=[(labels[boxes.index(b)], b) for b in fill])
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
            (start if i < self.split else menu).extend(steps_of([step], self.waits_for(frame, frames[i - 1][1] if i else None)))
        self.start_steps, self.menu_steps = start, menu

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
            return self.brain("borrow", folder=self.s.home, table=self.s.table, label=g["label"], slots=b["at"][2])[b["how"]]
        for salt in range(40):
            v = self.brain("value", want=g, seed=seed + 100 * salt, way=b["how"])
            v = v.upper() if b["capitals"] else v
            # A short number that an old record has already would open that record. A box of one or two places is no such key:
            # so small a number is always in the book somewhere.
            if b["at"][2] <= 2 or not (v.isdigit() and self.brain("taken", folder=self.s.home, table=self.s.table, value=v)):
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

    def landed(self, got, values):
        """The new row that the values are in, or None. A row with the deleted mark is no record."""
        if not got["after"]:
            return None
        typed = {k: v for k, v in values.items() if v}
        rows = [r for r in self.rows(got["after"], typed) if r["alive"] == 1 and r["oldRowsSame"] and len(r["found"]) * 2 >= len(typed)]
        return max(rows, key=lambda r: len(r["found"]), default=None)

    def rows(self, after, typed):
        return self.brain("landed", before=self.s.home, after=after, table=self.s.table, file=self.file, typed=typed)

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
        self.s.tries = ()
        for g in self.tried_ends:
            n, of = self.held(g)
            two = f"{g['rows']} living rows, so keys after the save made one too many"
            self.say(f"ending {g['name']}: {f'a living row with {'all' if n == of else 'only'} {n} of {of} values' if n else two if g['rows'] > 1 else 'no record'}" + (f" ({g['stop']})" if g["stop"] else ""))
        if not best:
            asked = [g["open"] for g in self.tried_ends if g["open"]]
            look = self.brain("look", frame=self.form, table=self.s.table)
            keys = [k["word"] + " = " + k["key"] for k in look["keys"] if k["key"] not in {d["key"] for d in look["danger"]}]
            which = ask.question("save", keys if len(keys) > 1 else [])
            two = any(g["rows"] > 1 for g in self.tried_ends)
            raise NotLearned("every ending that saved also made a second living row" if two else "no ending that we may press left a living record", asked or [which])
        self.good = max(best, key=lambda g: (not g["stop"], len(g["landed"]["found"])))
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
        """Runs each record with the shortest ending."""
        got = self.each([(self.try_ending, self.good["one"], v) for v in records])
        self.learn_answers(got)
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
            self.good = self.try_ending((name, keys, after, leave), self.base)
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
        columns = lambda: self.brain("columns", folder=a["after"], table=self.s.table, file=file, row=a["landed"]["row"], typed=[b["column"] for b in self.boxes if b["column"]])
        self.columns = columns()
        self.kinds = {c["name"]: c for c in self.columns["columns"]}
        if self.told_columns():
            return self.one_by_one()
        self.columns = columns()  # a person can have named one more
        if not self.columns["key"] and all(b["column"] for b in self.boxes):
            raise NotLearned("no box names one record alone, or the program counts its records in a column that no box fills")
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
                self.good = self.try_ending(self.good["one"], self.base)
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
        proven, rest = set(), sorted((x for x in letters if x.isprintable()), key=lambda x: not x.isalnum())
        places.sort(key=lambda x: (x["capitals"], -room(x)))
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
        return self.brain("mine", before=self.s.home, after=g["after"], table=self.s.table, file=self.file, row=new[0]["row"]) if new else {}

    def choices(self):
        """A box for one letter: which letters does it take? Q and Z are the control."""
        todo = [(x, v) for x in self.boxes if x["whose"] == "letter" and x["at"][2] == 1 for v in dict.fromkeys([x["first"], *"SNYXMFQZ"])]
        got = self.with_values([{**self.base, x["key"]: v} for x, v in todo])
        for x in self.boxes:
            good = [(v, g["stays"]) for (y, v), g in zip(todo, got) if y is x and g["landed"] and not g["stop"] and x["column"] in g["landed"]["found"].get(x["key"], [])]
            took = [v for v, _ in good]
            if took and not {"Q", "Z"} <= set(took):
                x["choices"] = took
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
        self.title = self.brain("title", frame=a, table=self.s.table, first=self.boxes[0]["at"], covered=[b["at"] for b in self.boxes] + self.kept_boxes)

    def build(self, open_row):
        lost = [x["key"] for x in self.boxes if not x["column"]]
        if lost:
            raise NotLearned(f"no column was found for: {', '.join(lost)}", [ask.question("column", box=k) for k in lost])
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
        title = self.brain_new("title", frame=frame, table=self.s.table, first=self.boxes[0]["at"], covered=covered)
        if not title:
            raise NotLearned("no title stands over the form")
        look = self.brain_new("look", frame=frame, table=self.s.table)
        fixed = [list(line.ljust(80)) for line in look["lines"]]
        for r, c, n in covered:
            fixed[r][c : c + n] = " " * n
        fixed = ["".join(line) for line in fixed]
        if self.private.clean(fixed) != fixed:
            raise NotLearned("a text that a person typed, or an old value of the shop, stands among the fixed words of the form, so the map would hold it")
        danger = [dict(label=k["word"], press=dict(key=k["key"])) for k in look["danger"] if k["key"] not in ("F11", "F12")]
        name = f"{self.a.id}-new-record"
        seen = dict(formId=name, formName=title["text"], programId=self.a.id, language=self.a.language, table=self.s.table, tableProof=self.table_proof, keyboard=self.s.conf.get("keyboard_layout", "us"),
                    evidenceId=f"learner-{name}", provenLetters=self.proven, startKeys=self.start_steps, pathKeys=self.menu_steps, boxes=seen_boxes, names=self.names, endKeys=plan["endKeys"], leaveKeys=plan["leaveKeys"],
                    afterSaveAnswers=plan["afterSaveAnswers"], title=title, screenPrint=self.brain_new("print", frame=frame, table=self.s.table, holes=covered), maskedCells=plan["maskedCells"], file=self.file,
                    keyColumn=self.columns["key"], openRow=open_row, dangerKeys=danger)
        built = self.brain_new("build", seen=seen, before=self.s.home, afters=[g["after"] for g in (*self.pair, self.good)])
        if built["problems"]:
            raise NotLearned("the map breaks a rule of the contract: " + "; ".join(built["problems"]))
        return built

    def reopen(self):
        """How the program shows a record again. The person's keys first, then ways that need no knowledge."""
        path = self.menu_steps[: self.path - self.split]
        ways = self.cut_ways() + ([("the keys that a person gave", dict(by="key", keys=steps_of(self.a.show)))] if self.a.show else [])
        ways += [("its key in the first box", dict(by="key", keys=path))]
        ways = [w for w in ways if w[1]["keys"]]
        boxes = {x["key"] for x in self.boxes}
        strange = [k for k in asks_for(steps_of(self.a.show)) if k not in boxes]
        if strange:
            raise NotLearned(f"the way to a record needs {', '.join(strange)}, and the form has only these boxes: {', '.join(sorted(boxes))}", [self.show_question()])
        after = self.pair[0]["after"]

        def one(way, out):
            built = self.build(way)
            got = self.look_at(after, built["map"], self.base, out)
            return built if self.shows(built["map"], self.base, got) else got["stop"] or "the last screen does not show all values of the record"

        self.reopens = []
        for name, way in ways:
            # one after the other, so nobody is asked about a key that is not needed
            got = one(way, self.new("reopen"))
            good = isinstance(got, dict)
            self.reopens.append((name, good, None if good else got))
            self.say(f"see it again by {name}: {'yes' if good else got}")
            if good:
                return got
        raise NotLearned("the record is in the file, but after a new start no screen showed all its values in the places of the form", [self.show_question()])

    def shows(self, m, values, again):
        """Does the last screen show every value of this record? It helps to choose the keys to a record, and nothing more: a program that always
        opens its newest record does that too."""
        return bool(again["last"]) and self.brain_new("shown", frame=again["last"], table=self.s.table, map=m, values=values)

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
        """The words in front of each key, from two more records. The driver of the cloud needs them in front of the first key of
        each row. In front of the others they only make it safer. Words that stand there once and not again are no words to wait for."""
        m, records = built["map"], [self.record(s) for s in (17, 18)]

        def one(values):
            made = type_record(self.s, m, values, self.new("words"), check=True)
            again = self.look_at(made["after"], m, values, self.new("words-again")) if made["after"] and not made["stop"] else None
            return dict(before=(made["before"], again["before"]), last=made["last"], asked_on=made["asked_on"]) if again and self.shows(m, values, again) else None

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
            line = all(frames) and self.brain("line", form=self.form_opened, on=[f for some in frames for f in some], cue=cue, holes=holes, table=self.s.table)
            if line and self.sayable(line["text"], values):
                to["line"] = line

    def sayable(self, text, also=()):
        """Is this no text of a person, no value of the shop and nothing that we typed?"""
        typed = [bare(v) for v in self.texts.values() if len(v) > 1] + [bare(v) for v in also if len(bare(v)) > 2]
        return not any(t and t in bare(text) for t in typed) and not self.old([text])[0] and self.private.clean([text]) == [text]

    def show_question(self):
        return ask.question("show")

    def brain_new(self, op, **more):
        """A Rust side of its own, for work in several threads."""
        b = Brain()
        try:
            return b(op, **more)
        finally:
            b.close()

    # ---- 7. ten records with the finished map ----
    def type_ten(self, built):
        """Types ten records, each into a fresh copy, and counts how many stand in the file afterwards. Then it starts the program again and keeps
        the last screen for a person to look at. Nothing here decides if the map is right."""
        m = built["map"]
        self.shas = {name: digest(built[name]) for name in ("form", "map")}

        def one(values):
            made, again = type_record(self.s, m, values, self.new("record"), check=True), None
            why = made["stop"] or self.brain_new("found", map=m, before=self.s.home, after=made["after"], typed=values)
            if not made["stop"]:
                again = self.look_at(made["after"], m, values, self.new("look"))
            return dict(typed=not made["stop"], found=not why, why=why, made=made, screen=again and again["last"], stop=again and again["stop"])

        self.tries = self.each([(one, self.record(s)) for s in SEEDS])
        for n, g in enumerate(self.tries, 1):
            self.say(f"record {n}: {'typed, and found in the file' if g['found'] else g['why']}")

    def looks(self):
        """The last screen of each look for a record, as text and without a word about it."""
        for n, g in enumerate(self.tries, 1):
            lines = self.brain("look", frame=g["screen"], table=self.s.table)["lines"] if g["screen"] else [f"no screen: {g['stop'] or g['why']}"]
            yield "\n".join([f"---- record {n}, the last screen after a new start", *(line.rstrip() for line in lines), ""])

    def letters(self):
        got = self.found_table = self.brain("letter_table", folder=self.s.home, screens=[self.first_form["cells"]])
        if got.get("proven") not in (None, self.s.table) and not self.answers["letters"]:
            raise NotLearned(f"the words of the files say {got['proven']}, and a person said {self.s.table}",
                             [ask.question("letters", [got["proven"], self.s.table])])
        proven = got.get("proven") == self.s.table
        self.table_proof = "words" if proven else "person"
        self.say(f"letters: {self.s.table}, {'named by words in the files' if proven else 'named by a person'}")

    def go(self):
        self.unchanged()
        self.letters()
        self.walk()
        self.draft()
        self.find_end()
        self.opened()
        self.one_by_one()
        built = self.fill_words(self.reopen())
        self.type_ten(built)
        return built

    # ---- what is left behind ----
    def report(self, built, fail):
        a, get = self.a, lambda name, default=None: getattr(self, name, default)
        mine = [x for x in get("boxes", [])]
        boxes = [{k: x.get(k) for k in ("key", "at", "whose", "column", "proof", "required", "choices", "further", "pool", "capitals")}
                 | dict(kind=x["guess"]["kind"], mask=x["guess"].get("mask"), first=None if x["whose"] == "borrowed" else x["first"], firstLength=len(x["first"])) for x in mine]
        by_itself = self.filled_by_program() if get("columns") else {}
        under = self.brain("understood", folder=self.pair[0]["after"], table=self.s.table, file=self.file, known=sorted({x["column"] for x in mine if x["column"]} | set(by_itself))) if get("columns") else None
        waiting, tries = self.s.allowed.waiting(), get("tries", [])
        one = next((q for q in [*(fail.open if fail else []), *self.asked] if len(q["answers"]) != 1), None)
        if waiting and not built:
            one = ask.question("allow", waiting)
        return dict(private=PRIVATE, program=a.id, draft=bool(built), why=str(fail) if fail else None, ask=one, typed=sum(g["typed"] for g in tries), found=sum(g["found"] for g in tries),
                    given=dict(run=a.run, letters=a.letters, conf=a.conf, start=a.start, menu=a.menu, show=a.show, texts=sorted(self.texts),
                       answers=self.s.told, allowed=self.s.allowed.count(), layout=bool(a.layout)),
                    boxes=boxes, leftAlone=[list(b) for b in get("kept_boxes", [])], filledByProgram=by_itself, noise=sorted(get("causes", {}).get("noise", [])),
                    stoppedAt=get("end"), refusedValues={str(list(at)): len(what) for at, what in (self.w.broke if get("w") else {}).items()},
                    endings=[self.ending(g) for g in get("tried_ends", [])], reopen=[dict(way=n, worked=g, why=w) for n, g, w in get("reopens", [])],
                    tries=[dict({k: g[k] for k in ("typed", "found", "why")}, changes=[[f, g["made"]["keys"] - k] for f, k in g["made"]["changes"]]) for g in tries], understood=under, letterTable=get("found_table"), shas=get("shas"), ownFiles=get("own_files", []), copies=self.copies, controlVisits=len(get("controls", [])),
                    longestGapMs=round(1000 * max(self.s.gaps, default=0.0), 2),
                    seconds=round(time.time() - self.t0), staged=dict(files=len(self.given), sha=hashlib.sha256(json.dumps(self.given, sort_keys=True).encode()).hexdigest(), answerFiles=sum(pathlib.Path(f).name.lower() in ANSWERS for f in self.given)),
                    made=datetime.date.today().isoformat(), code=ours())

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


def page(r, form):
    """The plain page for a person. It says what was done and counted, and no opinion about the map."""
    lines = [r["private"], "", f"# {form['name'] if form else r['program']}", "", "A draft of a map. Nobody has checked it. A person has to do that before a shop uses it." if r["draft"] else f"No map: {r['why']}.", ""]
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
        lines += [f"The boxes, and the values that we saw the program fill in, have {u['bytes']} of the {u['of']} bytes of one record. Bytes without a name: {gaps}.", ""]
    if r["tries"]:
        files = sorted({f for t in r["tries"] for f, _ in t["changes"]})
        lines += [f"With this map the learner typed {r['typed']} of {len(r['tries'])} invented records to the end, and found {r['found']} of them in the file afterwards. Found means: one more record stands in the file, "
                  "all others are as they were, and each box of the map has exactly the bytes of the typed value in its column. Any other byte counts as not found.", "",
                  f"These files changed while it typed: {', '.join(files) or 'none'}. Nobody has read what else changed in them.", "",
                  "looks.txt has the last screen for each record after a new start of the program. It is there for a person to look at, and the learner says nothing about it.", ""]
    n = r["given"]["allowed"]
    lines += [f"All of this was done on copies. By itself the learner pressed only the arrows and Tab, and typed its own letters into the boxes. For all other keys, also those that were given in advance, it asked {n['looks']} times, each time about one screen: {n['yes']} keys allowed, {n['no']} refused."]
    return "\n".join(lines) + "\n"


def new_folder(out, program):
    """The place for the result, when nothing is there yet. A folder that is there can hold files of somebody, also when it looks empty or is only
    a link, so the learner writes into none of them."""
    at = out.parent.resolve() / out.name
    if os.path.lexists(at):
        PLAIN.stop("--out must be a new folder, and something has this name already")
    if not at.parent.is_dir():
        PLAIN.stop("--out must stand in a folder that is there")
    if {program, REPO} & {*at.parents}:
        PLAIN.stop("--out must not stand in the folder of the program and not in the repo")
    return at


def main():
    p = Words(description="Draft a map of one form of an old program. A person has to check it before a shop uses it.")
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--run", required=True, help="the lines that start it, with ; between them")
    p.add_argument("--id")
    p.add_argument("--language", default="en")
    p.add_argument("--letters", type=int, default=437, help="the letter table, like 860")
    p.add_argument("--conf", nargs="*", default=[], help="settings of the emulator, like keyboard_layout='po 860'")
    p.add_argument("--start", nargs="*", default=[], help="keys to the first menu. A name, or one letter like =3, or the word ask for a longer text. Then the learner asks for it, or reads one line for each from its input")
    p.add_argument("--menu", nargs="*", default=[], help="keys from there to the form")
    p.add_argument("--show", nargs="*", default=[], help="keys that show a saved record, when the learner asks for them. @last_name types what the record holds in the box last_name")
    p.add_argument("--answer", nargs="*", default=[], help="the whole text of a question, as the report shows it, then = and the answer. Every question of the report can be answered like this")
    p.add_argument("--layout", type=pathlib.Path, help="how the records of a file that is not dBase are laid out. The learner never makes this up")
    p.add_argument("--quiet", type=float, default=0.6, help="seconds a screen must stand still on the way to the form")
    p.add_argument("--out", type=pathlib.Path, required=True, help="a new folder for the result. It must not be there yet, and the folder around it must")
    p.add_argument("--work", type=pathlib.Path, help="where the copies go. Never into the repo")
    a = p.parse_args()
    a.folder = a.folder.resolve()
    os.umask(0o077)  # what is written here is for the shop alone: folders 0700, files 0600
    a.id = a.id or a.folder.name
    top = pathlib.Path(a.work or tempfile.gettempdir()).resolve()
    a.out = new_folder(a.out, a.folder)
    if REPO in (top, *top.parents):
        PLAIN.stop("the copies are private to the shop, so they never go into the repo")
    if a.folder in (top, *top.parents):
        PLAIN.stop("the copies never go into the folder of the program")
    if a.layout:
        os.environ["LEARN_LAYOUTS"] = str(a.layout.resolve())
    sys.addaudithook(keep_away)
    private = Out(Brain)
    private.watch()
    try:
        sys.exit(0 if once(a, top, private)["draft"] else 3)
    except ask.BadAnswer as e:
        private.stop(e)


def once(given, top, private=None):
    """One whole attempt with what the person gave so far. Everything about it is new, so that nothing of an earlier attempt helps it."""
    a = argparse.Namespace(**vars(given))
    a.out.mkdir(0o700)  # and never one that is there: this stops then
    a.work = pathlib.Path(tempfile.mkdtemp(prefix=f"learn-{a.id}-", dir=top)).resolve()
    try:
        k = Learner(a, private)
    except BaseException:
        a.out.rmdir()  # ours, and still empty
        raise
    built, fail = None, None
    try:
        built = k.go()
    except NotLearned as e:
        fail = e
        k.say(f"no map: {e}")
    if built:
        try:
            write_tested(a.out, built, k.shas, k.private)
            k.private.write(a.out / "looks.txt", "\n".join([PRIVATE, "", *k.looks()]))
        except NotLearned as e:
            built, fail = None, e
            k.say(f"no map: {e}")
    report = k.private.clean(k.report(built, fail))
    k.private.write(a.out / "report.json", report)
    k.private.write(a.out / "page.md", page(report, built and built["form"]))
    said = f"a draft, and nobody has checked it: {report['typed']} of {len(report['tries'])} records typed to the end, {report['found']} found in the file" if report["draft"] else f"no map: {report['why']}"
    k.say(f"{said}. {k.copies} copies, {report['seconds']} seconds")
    k.private.say(a.work)
    k.pool.shutdown()
    k.brain.close()
    k.private.close()
    return report


if __name__ == "__main__":
    main()
