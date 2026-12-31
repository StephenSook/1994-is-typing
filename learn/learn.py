"""Learns one form of one old program. See docs/learner.md for the steps and the rules.

    ./scripts/learn <program folder> --run "PROGRAM.EXE" --menu Down Enter --out <folder>

Writes form.json, map.json, report.json and page.md, or says exactly why it could not. Nothing here knows a program:
what a person gave stands in the report, word for word.
"""
import argparse, collections, concurrent.futures, datetime, hashlib, json, os, pathlib, re, shutil, sys, tempfile, time

from fetch import fetch
from follow import open_again, type_record
from one import LAST_KEYS, REPO, Asked, Brain, Copy, Danger, Gone, NotLearned, Stuck, bare, cells, placeholders
from walk import Walk

ANSWERS = {"map.json", "form.json", "corrections.json", "found.json", "manifest.json"}
AT_ONCE = 4  # emulators
ROUNDS = 8  # copies that may get stuck before we give up


def keep_away(event, args):
    """The maps that were corrected by hand are the answer key. If this process ever opens one, it dies."""
    if event == "open" and isinstance(args[0], (str, bytes, os.PathLike)):
        p = pathlib.Path(os.fsdecode(args[0]))
        if p.name in ANSWERS and "programs" in p.parts:
            raise SystemExit(f"the learner tried to read an answer: {p.name}")


def press_of(step):
    return {"text": step[1:]} if step.startswith("=") else {"key": step}


def steps_of(keys, wait=None):
    got = [dict(press=press_of(k)) for k in keys]
    if got and wait:
        got[0]["waitFor"] = wait
    return got


def number(column):
    return column["type"] not in ("C", "D", "L", "M", "text", "text-nul", "padding")


# Values of the contract, names of the shop's files and columns, and hashes. All other texts of a map or a form are free words.
NOT_FREE = {"formId", "programId", "id", "file", "column", "keyColumn", "kind", "key", "screen", "letters", "readBack", "table", "tableSha", "proof", "order", "evidenceId",
            "keyboard", "provenLetters", "calendar", "decimal", "stored", "by", "screenPrint", "mask", "choices", "oldLanguage"}


def free_texts(data, path=""):
    if isinstance(data, dict):
        return [x for k, v in data.items() if k not in NOT_FREE or isinstance(v, dict) for x in free_texts(v, f"{path}/{k}")]
    if isinstance(data, list):
        return [x for n, v in enumerate(data) for x in free_texts(v, f"{path}/{n}")]
    return [(path, data)] if isinstance(data, str) else []


def strings(data):
    if isinstance(data, dict):
        return [x for v in data.values() for x in strings(v)]
    if isinstance(data, (list, tuple)):
        return [x for v in data for x in strings(v)]
    return [data] if isinstance(data, str) else []


def digest(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def write_tested(out, built, shas):
    """Writes exactly the objects that were tested. What stands in the files is read back and must have the same hash."""
    for name, sha in shas.items():
        if digest(built[name]) != sha:
            raise NotLearned(f"the {name} changed after the test")
    for name, sha in shas.items():
        (out / f"{name}.json").write_text(json.dumps(built[name], ensure_ascii=False, indent=1) + "\n", "utf8")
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


class Learner:
    def __init__(self, a):
        self.a, self.t0, self.copies, self.work = a, time.time(), 0, a.work
        self.asked = []  # questions that only a person can answer, seen on the way
        self.texts = {}  # what a person gave to type. It never leaves this process but to the old program
        a.start, a.menu, a.show = (placeholders(w, getattr(a, w), self.texts) for w in ("start", "menu", "show"))
        self.log = open(self.work / "learn.log", "w", encoding="utf8")
        for name, real in self.texts.items():
            try:
                real.encode(f"cp{a.letters}")
            except UnicodeEncodeError:
                raise SystemExit(f"{name} has a letter that is not in the table {a.letters}") from None
        self.borrowed = set()  # values of the shop that we had to type. They never leave this process either
        home, encode = self.stage(), f"cp{a.letters}"
        told = [dict(question=q, answer=x) for q, x in (one.rsplit("=", 1) for one in a.answer)]
        self.s = argparse.Namespace(folder=str(home), home=str(home), lines=a.run.split(";"), number=a.letters, table=encode, conf=dict(x.split("=", 1) for x in a.conf), idle=[],
                                    start=a.start, menu=a.menu, quiet=a.quiet, seed=1, told=told, secret=set(), texts=self.texts, own=[], used=set(), byte=lambda ch: ch.encode(encode)[0])
        self.brain = Brain()
        self.pool = concurrent.futures.ThreadPoolExecutor(AT_ONCE)

    def say(self, text):
        line = f"[{time.time() - self.t0:6.1f}] {self.safe(text)}"
        print(line, flush=True)
        self.log.write(line + "\n")
        self.log.flush()

    def secrets(self):
        return [*self.texts.values(), *sorted(self.borrowed)]

    def holds(self, texts):
        """Which of these texts hold a given or a borrowed text? The names of placeholders do not count."""
        return self.brain("holds", secrets=self.secrets(), texts=[re.sub(r"\{[a-z]+-\d+\}", "", t) for t in texts])["holds"]

    def safe(self, data):
        """For logs and reports, which nobody hashes: a text with a secret in it is left out as a whole. Names of properties stay."""
        found = strings(data)
        bad = {t for t, h in zip(found, self.holds(found)) if h} if found else set()

        def walk(d):
            if isinstance(d, dict):
                return {k: walk(v) for k, v in d.items()}
            if isinstance(d, (list, tuple)):
                return [walk(v) for v in d]
            return "(left out: it holds a text that must not be written down)" if isinstance(d, str) and d in bad else d

        return walk(data)

    def check_free(self, built):
        """The last look before the test. A map with a secret in a free text is not published, and it is not repaired either."""
        free = free_texts(built)
        for (path, _), bad in zip(free, self.holds([t for _, t in free]) if free else []):
            if bad:
                raise NotLearned(f"a given or a borrowed text stands in the map, at {path}")
        # A program can call a new file after a customer.
        new = [c["file"].rsplit(".", 1)[0] for c in built["map"]["sideChanges"] if c["file"] not in {f.upper() for f in self.given}]
        if any(self.old(new)) or any(self.holds(new)) if new else False:
            raise NotLearned("a new file of the program has a value of a record as its name")

    def fixed(self, texts):
        typed = [k["value"] for k in self.w.known.values() if k["value"]] if hasattr(self, "w") else []
        return self.brain("fixed", folder=self.s.home, table=self.s.table, hidden=[*self.secrets(), *typed], own=self.s.own, texts=[t or "" for t in texts])["texts"]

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
                return form, idle, c.keep()["changes"]

        try:
            a, b = self.each([(one, self.new("unchanged")) for _ in range(2)])
        except Asked as e:
            raise NotLearned(str(e), [e.open]) from None
        except (Stuck, Danger, Gone) as e:
            raise NotLearned(f"the way to the form does not work: {e}") from None
        differ = {i for i, (x, y) in enumerate(zip(cells(a[0]), cells(b[0]))) if x != y}
        self.s.idle = sorted(set(a[1]) | set(b[1]) | differ)
        self.own_files = sorted({f for f, _ in a[2]} & {f for f, _ in b[2]})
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
            if end not in ("saved", "answered", "back in a box we had") and not trail[-1:] and n < ROUNDS - 1:
                why = end
                continue
            if boxes < 2:
                why = f"{boxes} boxes, and then {end}"
                continue
            self.trail, self.end, self.add, self.kept, self.form, self.steps_seen, self.rounds = trail, end, add, kept, c.form, steps, n + 1
            return
        raise NotLearned(f"no copy came to the end of the form: {why}")

    # ---- 3. a first map, without columns ----
    def draft(self):
        known = self.w.known
        boxes = [t["at"] for t in self.trail if t["kind"] == "box" and t["at"] in known]
        typed = [known[b]["value"] for b in boxes if known[b]["value"]]
        labels = [known[b]["label"] for b in boxes]
        labels = [None if not x or any(bare(v) in bare(x) for v in typed if len(bare(v)) > 3) else x for x in labels]
        labels = [None if o or h else x for x, o, h in zip(labels, self.old(labels), self.holds([x or "" for x in labels]))]
        self.s.own = [x for x in labels if x]
        fixes = json.loads(self.a.fixes.read_text("utf8"))["fixes"] if self.a.fixes else []
        self.borrowed |= {known[b]["value"] for b in boxes if known[b]["whose"] == "borrowed"}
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
            (start if i < len(self.s.start) else menu).extend(steps_of([step], self.waits_for(frame, frames[i - 1][1] if i else None)))
        self.start_steps, self.menu_steps = start, menu

    def shown_choice(self, step, frame):
        """One letter that the menu itself shows, like 3 in "3. Items", is no secret. Any other text keeps its placeholder."""
        real = self.texts.get(step[2:-1], "") if step.startswith("={") else ""
        lines = self.brain("look", frame=frame, table=self.s.table)["lines"] if len(real) == 1 else []
        return f"={real}" if any(re.search(rf"(?<!\w){re.escape(real)}(?!\w)", x) for x in lines) else step

    def waits_for(self, frame, before):
        """Words that stand on this screen and not on the one before."""
        lines = lambda f: self.brain("look", frame=f, table=self.s.table)["lines"]
        now = lines(frame)
        was = lines(before) if before else [""] * len(now)
        found = [p.strip() for a, b in zip(now, was) for p in re.split(r"[\u2500-\u259f|]| {2,}", a) if p.strip() and p.strip() not in b]
        return max((x["fixed"] for x in self.fixed([p for p in found if not re.search(r"\d", p)]) if x["fixed"]), key=len, default=None)

    def plan(self, end, after, leave):
        inside = {r * 80 + c + i for r, c, n in [b["at"] for b in self.boxes] + self.kept_boxes for i in range(n)}
        rules = [{"key": b["key"], "screen": "main", "at": b["at"], "column": b["key"], "required": True, "maxBytes": b["at"][2], "letters": "as_typed", "readBack": "trimmed"} for b in self.boxes]
        return dict(startKeys=self.start_steps, pathKeys=self.menu_steps, boxes=rules, maskedCells=[list(b) for b in self.kept_boxes] + runs(set(self.s.idle) - inside),
                    endKeys=end, afterSaveAnswers=self.between + after, leaveKeys=leave, keyColumn="")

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
            v = self.brain("borrow", folder=self.s.home, table=self.s.table, label=g["label"], slots=b["at"][2])["values"][b["how"]]
            self.borrowed.add(v)
            return v
        for salt in range(40):
            v = self.brain("value", want=g, seed=seed + 100 * salt, way=b["how"])["value"]
            v = v.upper() if b["capitals"] else v
            # A short number that an old record has already would open that record.
            if not (v.isdigit() and self.brain("taken", folder=self.s.home, table=self.s.table, value=v)["taken"]):
                return v
        raise NotLearned(f"no new value for the box {b['key']}")

    # ---- 4. one ending for each copy ----
    def endings(self):
        """What could save: what happened by itself, a key that the screen calls save, then keys that often do."""
        esc, got = [dict(press={"key": "Esc"})] * 2, []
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
        got.update(name=name, plan=self.plan(end, after, leave), one=(name, end, after, leave), landed=self.landed(got, values))
        return got

    def landed(self, got, values):
        """The new row that the values are in, or None. A row with the deleted mark is no record."""
        if not got["after"]:
            return None
        typed = {k: v for k, v in values.items() if v}
        rows = self.brain("landed", before=self.s.home, after=got["after"], table=self.s.table, typed=typed)["landed"]
        return next((r for r in rows if r["alive"] == 1 and r["oldRowsSame"] and len(r["found"]) * 2 >= len(typed)), None)

    def find_end(self):
        self.base = self.record(1)
        tries, best, self.tried_ends = self.endings(), [], []
        for i in range(0, len(tries), AT_ONCE):
            some = self.each([(self.try_ending, t, self.base) for t in tries[i : i + AT_ONCE]])
            self.tried_ends += some
            best = [g for g in some if g["landed"]]
            if best:
                break
        for g in self.tried_ends:
            n = len(g["landed"]["found"]) if g["landed"] else 0
            self.say(f"ending {g['name']}: {f'a living row with {n} values' if n else 'no record'}" + (f" ({g['stop']})" if g["stop"] else ""))
        if not best:
            asked = [g["open"] for g in self.tried_ends if g["open"]]
            keys = [k["word"] + " = " + k["key"] for k in self.brain("look", frame=self.form, table=self.s.table)["keys"] if k["role"] != "danger"]
            keys = [k for k, x in zip(keys, self.fixed([k.rsplit(" = ", 1)[0] for k in keys])) if not x["hides"]]
            which = dict(about="the save key", question="Which key saves the record?", answers=keys if len(keys) > 1 else [], settles=[b["key"] for b in self.boxes])
            raise NotLearned("no ending that we may press left a living record", [{**o, "settles": which["settles"] + ["the question"]} for o in asked] or [which])
        self.good = self.uncut = max(best, key=lambda g: len(g["landed"]["found"]))
        self.shorten()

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
        file = self.good["landed"]["file"]
        other = [self.record(2, only=b["key"]) for b in self.boxes]
        a, b, *rest = self.with_values([self.base, self.base, *other])
        if not (a["landed"] and b["landed"]):
            raise NotLearned("the same keys saved once and not again")
        self.pair, self.file = (a, b), file
        changed = [(x["key"], g["after"], g["landed"]["row"]) for x, g, v in zip(self.boxes, rest, other) if g["landed"] and g["landed"]["file"] == file and self.base[x["key"]] != v[x["key"]]]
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
        self.columns = self.brain("columns", folder=a["after"], table=self.s.table, file=file, row=a["landed"]["row"])
        self.kinds = {c["name"]: c for c in self.columns["columns"]}
        self.say(f"columns: {sum(bool(b['column']) for b in self.boxes)} of {len(self.boxes)} boxes, {len(self.causes['noise'])} columns change by themselves")
        for x in self.boxes:
            c = self.kinds.get(x["column"] or "")
            if c and x["guess"]["kind"] in ("text", "digits") and not x["guess"].get("mask") and number(c):
                x["guess"] = dict(x["guess"], kind="number", places=c["places"])
        self.choices()
        self.short_lists()
        self.empties()
        self.prove_letters()

    def prove_letters(self):
        """Only a letter that we typed, saw in the box and found in the file may ever be typed for a person."""
        places = [x for x in self.boxes if x["column"] and x["whose"] == "ours" and not x.get("choices") and x["guess"]["kind"] == "text" and not x["guess"].get("mask") and self.kinds[x["column"]]["type"] in ("C", "text")]
        room = lambda x: min(x["at"][2], self.kinds[x["column"]]["len"])
        letters = "".join(bytes([b]).decode(f"cp{self.a.letters}", "ignore") for b in (*range(33, 127), *range(128, 176), *range(224, 255)))
        proven, rest, self.proven = set(), [x for x in letters if x.isprintable()], ""
        for size in (99, 99, 8, 3):  # the ones that got lost go again in shorter pieces, so that one bad letter does not hide the others
            jobs, left = [], list(rest)
            while left and places and len(jobs) < 2 * AT_ONCE:
                job = {}
                for x in places:
                    n = min(size, room(x))
                    if left:
                        job[x["key"]], left = "".join(left[:n]), left[n:]
                jobs.append(job)
            if not jobs:
                break
            before = len(proven)
            for job, g in zip(jobs, self.with_values([{**self.base, **job} for job in jobs])):
                row = self.my_row(g)
                for x in places:
                    typed, shown = job.get(x["key"], self.base[x["key"]]), g["shown"].get(tuple(x["at"]), "")
                    proven |= {a for a, b, c in zip(typed, row.get(x["column"], ""), shown) if a == b == c}
            rest = [x for x in rest if x not in proven]
            if len(proven) == before and size == 8:
                break
        self.proven = "".join(sorted(proven))
        self.say(f"letters that were typed, shown and stored: {len(self.proven)}")

    def my_row(self, g):
        """The values of the row that this copy made. The Rust side refuses a row that was there before."""
        if not g["after"]:
            return {}
        rows = self.brain("landed", before=self.s.home, after=g["after"], table=self.s.table, typed={})["landed"]
        new = [r for r in rows if r["file"] == self.file and r["alive"] == 1 and r["oldRowsSame"]]
        return self.brain("mine", before=self.s.home, after=g["after"], table=self.s.table, file=self.file, row=new[0]["row"])["values"] if new else {}

    def choices(self):
        """A box for one letter: which letters does it take? Q and Z are the control."""
        todo = [(x, v) for x in self.boxes if x["whose"] == "letter" and x["at"][2] == 1 for v in dict.fromkeys([x["first"], *"SNYXMFQZ"])]
        got = self.with_values([{**self.base, x["key"]: v} for x, v in todo])
        for x in self.boxes:
            took = [v for (y, v), g in zip(todo, got) if y is x and g["landed"] and not g["stop"] and x["column"] in g["landed"]["found"].get(x["key"], [])]
            if took and not {"Q", "Z"} <= set(took):
                x["choices"] = took
                self.say(f"the box {x['key']} takes {' '.join(took)}")

    def short_lists(self):
        """A box of two or three letters often takes only what the program has in a list, like the states of a country. Which of our
        values does it take? The tests use only these, and the form says so."""
        todo = [(x, v) for x in self.boxes if x["whose"] == "ours" and x["guess"]["kind"] == "text" and 2 <= x["at"][2] <= 3 and x["column"] for v in dict.fromkeys(self.value(x, n) for n in range(1, 11))]
        got = self.with_values([{**self.base, x["key"]: v} for x, v in todo])
        for x in self.boxes:
            all = [v for y, v in todo if y is x]
            took = [v for (y, v), g in zip(todo, got) if y is x and g["landed"] and not g["stop"] and x["column"] in g["landed"]["found"].get(x["key"], [])]
            if took and len(took) < len(all):
                x["pool"] = took
                self.say(f"the box {x['key']} refused {len(all) - len(took)} of {len(all)} values")

    def empties(self):
        """Leave one box empty in each copy. A number is stored as 0 then, so it stays a box that must be filled."""
        todo = [x for x in self.boxes if x["column"]]
        got = self.with_values([{**self.base, x["key"]: ""} for x in todo])
        for x, g in zip(todo, got):
            enough = len(self.good["landed"]["found"]) - 1
            x["required"] = not (g["landed"] and not g["stop"] and len(g["landed"]["found"]) >= enough and not number(self.kinds[x["column"]]))

    # ---- 6. the map, and a new start ----
    def opened(self):
        """The form as it stands right after the path: what the title and the print are taken from."""

        def one(out):
            with Copy(self.s, out) as c:
                c.open()
                c.add()
                return c.f

        a, b = self.each([(one, self.new("form")) for _ in range(2)])
        self.s.idle = sorted(set(self.s.idle) | {i for i, (x, y) in enumerate(zip(cells(a), cells(b))) if x != y})
        self.form_opened = a

    def build(self, open_row):
        lost = [x["key"] for x in self.boxes if not x["column"]]
        if lost:
            raise NotLearned(f"no column is proven for: {', '.join(lost)}", [dict(about=f"the box {k}", question=f"Where does the program keep {k}?", answers=[], settles=[k]) for k in lost])
        seen_boxes = []
        for x in self.boxes:
            g, day = x["guess"], self.kinds[x["column"]]["type"] == "D"
            seen_boxes.append(dict(at=x["at"], column=x["column"], required=x["required"], capitals=x["capitals"], mask=g.get("mask"), choices=x.get("choices"), places=None,
                                   date=["mdy" if x["how"] == 1 else "dmy", g.get("yearDigits", 2)] if day else None,
                                   hint=f"like {self.base[x['key']]}" if day else "It must be one that the program knows already" if x["whose"] == "borrowed" or x.get("pool") else None))
        plan, frame = self.good["plan"], self.form_opened
        covered = [x["at"] for x in self.boxes] + plan["maskedCells"]
        title = self.brain_new("title", frame=frame, table=self.s.table, first=self.boxes[0]["at"], covered=covered)["title"]
        if not title or self.fixed([title["text"]])[0]["hides"]:
            raise NotLearned("no title stands over the form, or it holds a value of a record")
        mine = [x["column"] for x in self.boxes]
        keys = [k for k in self.columns["keys"] if k in mine] or [k for k in self.columns["keys"] if k in self.columns["filled"]]
        if not keys:
            raise NotLearned("no column names one row alone")
        look = self.brain_new("look", frame=frame, table=self.s.table)
        danger = [dict(label=k["word"], press=dict(key=k["key"])) for k in look["keys"] if k["role"] == "danger" and k["key"] not in ("F11", "F12")]
        for d, x in zip(danger, self.fixed([d["label"] for d in danger])):
            d["label"] = x["fixed"] or (d["press"]["key"] if x["hides"] else d["label"])
        name = f"{self.a.id}-{self.a.form}"
        seen = dict(formId=name, formName=self.a.name or title["text"], programId=self.a.id, language=self.a.language, table=self.s.table, tableProof=self.table_proof, keyboard=self.s.conf.get("keyboard_layout", "us"),
                    evidenceId=f"learner-{name}", provenLetters=self.proven, startKeys=self.start_steps, pathKeys=self.menu_steps, boxes=seen_boxes, names=self.names, endKeys=plan["endKeys"], leaveKeys=plan["leaveKeys"],
                    afterSaveAnswers=plan["afterSaveAnswers"], title=title, screenPrint=self.brain_new("print", frame=frame, table=self.s.table, holes=covered)["print"], maskedCells=plan["maskedCells"], file=self.file,
                    keyColumn=keys[0], openRow=open_row, dangerKeys=danger)
        built = self.brain_new("build", seen=seen, before=self.s.home, afters=[g["after"] for g in (*self.pair, self.good)])
        if built["problems"]:
            raise NotLearned("the map breaks a rule of the contract: " + "; ".join(built["problems"]))
        return built

    def key_of(self, m, values):
        return values.get(next((x["key"] for x in m["boxes"] if x["column"] == m["keyColumn"]), None))

    def reopen(self):
        """How the program shows a record again. The person's keys first, then ways that need no knowledge."""
        path = self.menu_steps[: len(self.s.menu)]
        ways = [("the keys that a person gave", dict(by="key", keys=steps_of(self.a.show)))] if self.a.show else []
        ways += [("its key in the first box", dict(by="key", keys=path)), ("End", dict(by="last", keys=path + steps_of(["End"]))), ("PageDown", dict(by="last", keys=path + steps_of(["PageDown"]))),
                 ("PageUp", dict(by="last", keys=path + steps_of(["PageUp"]))), ("the form as it opens", dict(by="last", keys=path))]
        ways = [w for w in ways if w[1]["keys"]]
        after = self.pair[0]["after"]

        def one(way, out):
            built = self.build(way)
            m = built["map"]
            key = self.key_of(m, self.base)
            if way["by"] == "key" and key is None and "a person" not in str(out):
                way["by"] = "last"
            got = open_again(self.setup(folder=str(after)), m, key, out)
            said = self.brain_new("saved", map=m, before=self.s.home, after=after, asked=self.base, reopened=got["frame"])
            return built if said["saved"] else (got["stop"] or said["why"])

        self.reopens = []
        for i in range(0, len(ways), AT_ONCE):
            some = ways[i : i + AT_ONCE]
            for (name, _), got in zip(some, self.each([(one, w, self.new("reopen")) for _, w in some])):
                good = isinstance(got, dict)
                self.reopens.append((name, good, None if good else got))
                self.say(f"see it again by {name}: {'yes' if good else got}")
                if good:
                    return got
        raise NotLearned("the record is in the file, but the program did not show it after a new start",
                         [dict(about="the way to a record", question="Which keys show a saved record?", answers=[], settles=["the second look at every record"])])

    def brain_new(self, op, **more):
        """A Rust side of its own, for work in several threads."""
        b = Brain()
        try:
            return b(op, **more)
        finally:
            b.close()

    # ---- 7. the test that decides ----
    def test(self, built):
        self.check_free(built)
        m = built["map"]
        self.shas = {name: digest(built[name]) for name in ("form", "map")}
        sha = self.shas["map"]

        def one(part, values):
            made = type_record(self.s, m, values, self.new(part), check=True)
            said, again = {}, dict(frame=None, stop=None)
            if made["after"]:
                if not made["stop"]:
                    again = open_again(self.setup(folder=str(made["after"])), m, self.key_of(m, values), self.new(part + "-again"))
                said = self.brain_new("saved", map=m, before=self.s.home, after=made["after"], asked=values, reopened=again["frame"])
            ok = bool(said.get("saved")) and not made["stop"]
            # A copy that broke says nothing about a bad record: that is no refusal.
            return dict(part=part, values=digest(values), map=sha, checked=ok, reopened=ok and said["shownAt"] is not None, refused=not ok and bool(made["after"]), why=made["stop"] or again["stop"] or said.get("why"), said=said, made=made)

        tries = [("test", self.record(s)) for s in range(11, 16)]
        bad, self.bad_note = self.bad_record()
        got = self.each([(one, *t) for t in tries + ([("bad", bad)] if bad else [])])
        # Made only now, after the map is fixed and the test records are done.
        got += self.each([(one, "unseen", self.record(s)) for s in range(self.a.unseen, self.a.unseen + 5)])
        for g in got:
            self.say(f"{g['part']}: {'found and seen again' if g['checked'] else f'not saved ({g['why']})'}")
        self.tries, self.map_sha = got, sha
        self.verdict = self.brain("publish", tries=[{k: g[k] for k in ("part", "values", "map", "checked", "reopened", "refused")} for g in got])

    def bad_record(self):
        for x in self.boxes:
            g = {k: v for k, v in x["guess"].items() if k != "mask"}
            got = self.brain("bad", want={**g, "choices": x.get("choices", [])})["bad"]
            if got:
                return {**self.record(16), x["key"]: got[0]}, dict(box=x["key"], what=got[1])
        return None, None

    def letters(self):
        got = self.found_table = self.brain("letter_table", folder=self.s.home, help=[], screens=[self.first_form["cells"]])
        if got.get("proven") not in (None, self.s.table):
            raise NotLearned(f"the words of the files say {got['proven']}, and a person said {self.s.table}",
                             [dict(about="the letter table", question="Which letters does the shop use?", answers=[got["proven"], self.s.table], settles=["all letters"])])
        self.table_proof = "words" if got.get("proven") else "person"
        self.say(f"letters: {self.s.table}, {'proven by words in the files' if got.get('proven') else 'named by a person'}")

    def go(self):
        self.unchanged()
        self.letters()
        self.walk()
        self.draft()
        self.find_end()
        self.opened()
        self.one_by_one()
        built = self.reopen()
        self.test(built)
        return built

    # ---- what is left behind ----
    def report(self, built, fail):
        a, get = self.a, lambda name, default=None: getattr(self, name, default)
        mine = [x for x in get("boxes", [])]
        boxes = [{k: x.get(k) for k in ("key", "at", "whose", "column", "proof", "required", "choices", "pool", "capitals")}
                 | dict(kind=x["guess"]["kind"], mask=x["guess"].get("mask"), first=None if x["whose"] == "borrowed" else x["first"], firstLength=len(x["first"])) for x in mine]
        by_itself = self.filled_by_program() if get("columns") else {}
        under = self.brain("understood", folder=self.pair[0]["after"], table=self.s.table, file=self.file, known=sorted({x["column"] for x in mine if x["column"]} | set(by_itself))) if get("columns") else None
        ask = self.brain("question", open=[*(fail.open if fail else []), *self.asked])["ask"]
        # A program can call a new file after a customer, so only files that were there before are named.
        tries, own_files = [], {f.upper() for f in self.given}
        for g in get("tries", []):
            # A stored value that is not what we typed can come from an old record, so only its length is told.
            differ = [dict(field=d["field"], kind=d["kind"], **({} if d["field"] in self.s.secret else dict(typed=d["typed"], **(dict(storedLength=len(d["stored"])) if d["kind"] == "wrong" else dict(stored=d["stored"])))))
                      for d in g["said"].get("differences", [])]
            tries.append(dict(part=g["part"], saved=g["checked"], why=None if g["checked"] else g["why"], differences=differ, shownAt=g["said"].get("shownAt"), changes=[[f if f in own_files else "a new file", g["made"]["keys"] - k] for f, k in g["made"]["changes"]]))
        verdict = get("verdict")
        return self.safe(dict(program=a.id, form=a.form, published=bool(verdict and verdict["published"]), why=str(fail) if fail else "; ".join(verdict["why"]) or None, ask=ask, verdict=verdict,
                    given=dict(run=a.run, letters=a.letters, conf=a.conf, start=a.start, menu=a.menu, show=a.show, texts=sorted(self.texts),
                       # The program asked exactly this and the answer was used, so both are words of the screen. Others are only counted.
                       answers=[t for t in self.s.told if t["question"] in self.s.used], answersNotUsed=sum(t["question"] not in self.s.used for t in self.s.told), names=bool(a.fixes), layout=bool(a.layout)),
                    boxes=boxes, leftAlone=[list(b) for b in get("kept_boxes", [])], filledByProgram=by_itself, noise=sorted(get("causes", {}).get("noise", [])),
                    refusedValues={str(list(at)): len(what) for at, what in (self.w.broke if get("w") else {}).items()},
                    endings=[dict(name=g["name"], record=bool(g["landed"]), stop=g["stop"]) for g in get("tried_ends", [])], reopen=[dict(way=n, worked=g, why=w) for n, g, w in get("reopens", [])],
                    badRecord=get("bad_note"), tries=tries, understood=under, letterTable=get("found_table"), mapSha=get("map_sha"), ownFiles=[f for f in get("own_files", []) if f in own_files], copies=self.copies,
                    seconds=round(time.time() - self.t0), staged=dict(files=len(self.given), sha=hashlib.sha256(json.dumps(self.given, sort_keys=True).encode()).hexdigest(), answerFiles=sum(pathlib.Path(f).name.lower() in ANSWERS for f in self.given)),
                    made=datetime.date.today().isoformat()))

    def filled_by_program(self):
        """Columns that no box fills and that we can explain: they hold what a box showed that the program filled in itself."""
        shown = {str(list(b)): self.w.known[b]["shown"].strip() for b in self.kept_boxes if self.w.known[b]["shown"].strip()}
        rows = self.brain("landed", before=self.s.home, after=self.pair[0]["after"], table=self.s.table, typed=shown)["landed"] if shown else []
        mine, got = {x["column"] for x in self.boxes}, {}
        for at, columns in next((r["found"] for r in rows if r["file"] == self.file), {}).items():
            free = [c for c in columns if c not in mine]
            if len(free) == 1:
                got[free[0]] = at
        return got


def page(r, form):
    """The plain page for a person."""
    lines = [f"# {form['name'] if form else r['program']}", "", "Published: the form may be used." if r["published"] else f"Not published: {r['why']}.", ""]
    if r["ask"]:
        lines += [f"One question: {r['ask']['question']}", "", *[f"- {a}" for a in r["ask"]["answers"]], ""]
    if form:
        lines += ["| Box | Old label | Kind | Limit | Must be filled |", "|---|---|---|---|---|"]
        for f in form["fields"]:
            b = f["box"]
            limit = " ".join(b["choices"]) if b.get("choices") else f"{b['maxBytes']} letters" + (f", pattern {b['mask']}" if b.get("mask") else "")
            lines.append(f"| {f['label']} | {f['oldLabel']} | {f['kind']} | {limit} | {'yes' if b['required'] else 'no'} |")
        lines.append("")
    if r["understood"]:
        u = r["understood"]
        gaps = ", ".join(f"{g['at']} to {g['at'] + g['len'] - 1}" for g in u["unknown"]) or "none"
        lines += [f"We understand {u['bytes']} of {u['of']} bytes of this record. Unknown bytes: {gaps}.", ""]
    if r["tries"]:
        good = lambda p: f"{sum(t['saved'] for t in r['tries'] if t['part'] == p)} of {sum(t['part'] == p for t in r['tries'])}"
        lines += [f"Test records saved: {good('test')}. New records that the learner never saw: {good('unseen')}.", ""]
        if r["badRecord"]:
            saved = next(t for t in r["tries"] if t["part"] == "bad")["saved"]
            lines += [f"A bad record ({r['badRecord']['what']}, in {r['badRecord']['box']}): {'saved, and that is wrong' if saved else 'refused or flagged'}.", ""]
    lines.append("Keys that the screen calls delete, post, close, purge, print or format are never pressed.")
    return "\n".join(lines) + "\n"


def main():
    p = argparse.ArgumentParser(description="Learn one form of an old program.")
    p.add_argument("folder", type=pathlib.Path)
    p.add_argument("--run", required=True, help="the lines that start it, with ; between them")
    p.add_argument("--id")
    p.add_argument("--form", default="new-record")
    p.add_argument("--name", help="a name for the form")
    p.add_argument("--language", default="en")
    p.add_argument("--letters", type=int, default=437, help="the letter table, like 860")
    p.add_argument("--conf", nargs="*", default=[], help="settings of the emulator, like keyboard_layout='po 860'")
    p.add_argument("--start", nargs="*", default=[], help="keys to the first menu. A name, or =text")
    p.add_argument("--menu", nargs="*", default=[], help="keys from there to the form")
    p.add_argument("--show", nargs="*", default=[], help="keys that show a saved record, when the learner asks for them")
    p.add_argument("--answer", nargs="*", default=[], help="the whole text of a question, as the report shows it, then = and the answer")
    p.add_argument("--layout", type=pathlib.Path, help="how the records of a file that is not dBase are laid out. The learner never makes this up")
    p.add_argument("--quiet", type=float, default=0.6, help="seconds a screen must stand still on the way to the form")
    p.add_argument("--fixes", type=pathlib.Path, help='a person\'s names: {"fixes": [{oldLabel, at, label}]}')
    p.add_argument("--unseen", type=int, default=0, help="where the last five records start. 0: a new place every time")
    p.add_argument("--out", type=pathlib.Path, required=True)
    p.add_argument("--work", type=pathlib.Path, help="where the copies go. Never into the repo")
    a = p.parse_args()
    a.folder, a.out = a.folder.resolve(), a.out.resolve()
    a.id = a.id or a.folder.name
    a.unseen = a.unseen or 1000 + int.from_bytes(os.urandom(2), "big")
    a.work = pathlib.Path(tempfile.mkdtemp(prefix=f"learn-{a.id}-", dir=a.work)).resolve()
    if REPO in a.work.parents:
        sys.exit("the copies hold the shop's files, so they never go into the repo")
    if a.fixes is None and (a.out / "fixes.json").exists():
        a.fixes = a.out / "fixes.json"
    if a.layout:
        os.environ["LEARN_LAYOUTS"] = str(a.layout.resolve())
    sys.addaudithook(keep_away)
    k = Learner(a)
    built, fail = None, None
    try:
        built = k.go()
    except NotLearned as e:
        fail = e
        k.say(f"not learned: {e}")
    a.out.mkdir(parents=True, exist_ok=True)
    for name in ("form", "map"):
        (a.out / f"{name}.json").unlink(missing_ok=True)  # a map of an earlier run must not stand beside this report
    if built:
        try:
            write_tested(a.out, built, k.shas)
        except NotLearned as e:
            built, fail, k.verdict = None, e, None
            k.say(f"not learned: {e}")
    report = k.report(built, fail)
    (a.out / "report.json").write_text(json.dumps(report, ensure_ascii=False, indent=1) + "\n", "utf8")
    (a.out / "page.md").write_text(page(report, built and built["form"]), "utf8")
    k.say(f"{'published' if report['published'] else 'not published'}: {report['why'] or 'all tests passed'}. {k.copies} copies, {report['seconds']} seconds")
    print(a.work)
    k.pool.shutdown()
    k.brain.close()
    sys.exit(0 if report["published"] else 3)


if __name__ == "__main__":
    main()
