"""Finds the boxes of one form by filling them, one after the other. A copy that gets stuck teaches the next copy."""
import re, time

from one import Copy, Danger, Gone, Stuck, bare, moved

DATE = re.compile(r"[ \d]{2}([/.\-])[ \d]{2}\1[ \d]{2,4}")
NUMBER = re.compile(r" *[\d]*[.,]\d+ *")
MARKS = "/.-()'\":,"


def mask_of(content):
    """The marks that the program prints in an empty box, as a pattern: 9 for each place where a digit goes."""
    if not any(c in MARKS for c in content):
        return None
    return "".join(c if c in MARKS else "9" for c in content)


def guess(content, label):
    """What the empty box looks like. The first idea only: what the box does with a value decides."""
    text, n = content.strip(), len(content)
    want = dict(label=label or "", slots=n, kind="text")
    if DATE.fullmatch(content.rstrip() if len(content.rstrip()) in (8, 10) else content):
        year = n - 6
        return dict(want, kind="date", order="dmy", yearDigits=4 if year >= 4 else 2, mark=DATE.match(content)[1])
    mask = mask_of(content)
    if mask and not re.search(r"[A-Za-z]", content):
        if re.search(r"\d", text) and NUMBER.fullmatch(content) and len(text) - 1 - max(text.find("."), text.find(",")) <= 3:
            return dict(want, kind="number", places=len(text) - 1 - max(text.find("."), text.find(",")))
        slots = mask.count("9")
        return dict(want, kind="time" if re.search(r"['\":]", mask) and slots in (4, 6) else "digits", slots=slots, mask=mask)
    if re.fullmatch(r"\d+", content) and n > 1:
        return dict(want, kind="digits")
    if re.fullmatch(r" *0", content) and n > 1:
        return dict(want, kind="number", places=0)
    return want


class Walk:
    """What the copies learned so far about the boxes, by place."""

    def __init__(self):
        self.known, self.broke, self.last = {}, {}, None

    def tries(self, c, at, g):
        """(value, whose, how) for one box, best idea first."""
        broke = self.broke.get(at, set())
        held = re.search(r"[1-9A-Za-z]", c.content(list(at)))
        counted = re.fullmatch(r"\d+", c.content(list(at)).strip()) and c.brain("next_number", folder=c.s.folder, table=c.s.table, value=c.content(list(at)).strip())["next"]
        if held and (counted or g["kind"] in ("date", "time")):
            yield "", "kept", "the program filled it"
        for way in range(4):
            v = c.brain("value", want={k: x for k, x in g.items() if k not in ("mask",)}, seed=c.s.seed, way=way)["value"]
            if v and ("ours", v) not in broke:
                yield v, "ours", way
        if held:
            yield "", "kept", "the program filled it"
        if ("empty", "") not in broke:
            for n, v in enumerate(c.brain("borrow", folder=c.s.folder, table=c.s.table, label=g["label"], slots=at[2])["values"]):
                if ("borrowed", n) not in broke:
                    yield v, "borrowed", n
        if at[2] <= 3:
            for letter in "SNYXMFABCDEGHIJKLOPQRTUVWZ0123456789":
                if ("letter", letter) not in broke:
                    yield letter, "letter", letter
        yield "", "empty", ""

    def one_box(self, c, at, label, seen):
        before = c.f
        content = c.content(list(at))
        g = guess(content, label)
        for value, whose, how in self.tries(c, at, g):
            self.last = (at, whose, value if whose == "ours" else how)
            for again in range(2):
                if c.content(list(at)) != content:
                    c.clear(list(at))
                    if c.look()["here"] != list(at):
                        raise Stuck(f"clearing the box {label or at} left it")
                typed = c.type(list(at), value, ours=whose in ("ours", "letter")) if value else dict(typed=0, silent=[])
                now = c.look()
                shown = c.content(list(at))
                lost = typed["silent"] and len(typed["silent"]) < len(value) and now["here"] == list(at)
                if not lost:
                    break
            same = bare(shown) == bare(value) or (g["kind"] == "number" and re.sub(r"\D", "", shown).strip("0") == re.sub(r"\D", "", value).strip("0"))
            if value and now["here"] == list(at) and not same:
                self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                continue
            if now["here"] == list(at):
                try:
                    c.press("Enter")
                except Danger:  # with this value in it the box looks like an answer. Another value may do
                    self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                    continue
            what, now = c.where(before, c.form, seen)
            if what == "box" and tuple(now["here"]) == at:
                self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                continue
            spec = dict(at=at, label=label, guess=g, content=content, whose=whose, value=value, how=how, shown=shown,
                        capitals=bool(value) and shown.strip() != value and shown.strip() == value.upper())
            return spec, what
        raise Stuck(f"the box {label or at} takes nothing that we tried")

    def failed(self):
        """A copy got stuck right after this try. The next copy leaves it out."""
        if self.last:
            at, whose, what = self.last
            self.known.pop(at, None)
            self.broke.setdefault(at, set()).add((whose, what))

    def run(self, c, limit=170):
        """Fill the form in this copy. Known boxes get what worked before. Returns the trail of boxes and questions."""
        c.form = c.f
        trail, seen, end = [], [], time.time() + limit
        what, now = c.where(c.f, c.f, seen)
        before = c.f
        while time.time() < end:
            if what == "box" and now["here"]:
                at = tuple(now["here"])
                if at in seen:
                    return trail, "back in a box we had"
                seen.append(at)
                before = c.f
                if at in self.known:
                    k = self.known[at]
                    if k["value"]:
                        c.type(list(at), k["value"], ours=k["whose"] in ("ours", "letter"))
                    if c.look()["here"] == list(at):
                        c.press("Enter")
                    what, now = c.where(before, c.form, seen)
                    if what == "box" and tuple(now["here"]) == at:
                        self.known.pop(at)
                        raise Stuck("a box refused a value that it took before")
                else:
                    k, what = self.one_box(c, at, now["label"], seen)
                    now = c.look(before=c.form)
                    if what != "window":
                        self.known[at] = k
                    else:
                        self.maybe = (at, k)
                trail.append(("box", at))
            elif what == "question":
                q = now["asks"]
                trail.append(("question", q["words"], "no" if q["more"] or q["judged"] == "danger" else "yes" if q["judged"] == "harmless" else "a person"))
                if len([t for t in trail if t[0] == "question"]) > 6:
                    return trail, "too many questions"
                before = c.f
                c.answer(q, yes=not q["more"] and q["judged"] == "harmless")
                what, now = c.where(before, c.form, seen)
            elif what == "window":
                # A list or a message over the form. Enter takes its line. When that leads on, the box is done.
                before = c.f
                trail.append(("window",))
                c.press("Enter")
                what, now = c.where(before, c.form, seen)
                at, k = self.maybe if getattr(self, "maybe", None) else (None, None)
                if at:
                    if what == "box" and tuple(now["here"]) != at:
                        self.known[at] = dict(k, window=True)
                    else:
                        self.broke.setdefault(at, set()).add((k["whose"], k["value"] if k["whose"] == "ours" else k["how"]))
                        if what == "box":
                            seen.remove(at)
                    self.maybe = None
                elif [t[0] for t in trail[-3:]] == ["window"] * 3:
                    return trail, "windows that do not go away"
            else:
                return trail, what
            self.last = None
        return trail, "time"
