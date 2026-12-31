"""Finds the boxes of one form by filling them, one after the other. A copy that gets stuck teaches the next copy."""
import re, time

from one import Danger, Ended, Stuck, Unproven, bare, cells, moved

DATE = re.compile(r"[ \d]{2}([/.\-])[ \d]{2}\1(?:[ \d]{2}|[ \d]{4})")  # three places for a year are no date, but a number with a pattern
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
    day = DATE.fullmatch(content.rstrip()) or DATE.fullmatch(content)
    if day:
        return dict(want, kind="date", order="dmy", yearDigits=len(day[0]) - 6, mark=day[1])
    mask = mask_of(content)
    if mask and not re.search(r"[A-Za-z]", content):
        if re.search(r"\d", text) and NUMBER.fullmatch(content) and len(text) - 1 - max(text.find("."), text.find(",")) <= 3:
            return dict(want, kind="number", places=len(text) - 1 - max(text.find("."), text.find(",")))
        if re.fullmatch(r"9*[.,]9{1,2}", mask):  # one mark with one or two places after it: a price, also when the box is empty
            return dict(want, kind="number", places=len(re.split("[.,]", mask)[1]))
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
        self.known, self.broke, self.last, self.seen, self.over = {}, {}, None, [], None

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
                        raise Stuck(f"clearing the box at {at} left it")
                typed = c.type(list(at), value, ours=whose in ("ours", "letter")) if value else dict(typed=0, silent=[])
                now = c.look()
                shown = c.content(list(at))
                lost = typed["silent"] and len(typed["silent"]) < len(value) and now["here"] == list(at)
                if not lost:
                    break
            same = bare(shown) == bare(value) or (g["kind"] == "number" and re.sub(r"\D", "", shown).strip("0") == re.sub(r"\D", "", value).strip("0"))
            if now["asks"] and now["asks"]["active"] and now["asks"]["yes"] and not now["field"] and now["here"] != list(at):
                pass  # it asks something: the caller answers it
            elif value and now["here"] == list(at) and not same:
                self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                continue
            if now["here"] == list(at):
                try:
                    c.press("Enter", at=list(at))
                except Danger:  # with this value in it the box looks like an answer. Another value may do
                    self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                    continue
            what, now = c.where(before, c.form, seen)
            if what == "box" and tuple(now["here"]) == at:
                self.broke.setdefault(at, set()).add((whose, value if whose == "ours" else how))
                continue
            spec = dict(at=at, label=label, guess=g, content=content, whose=whose, value=value, how=how, shown=shown, stays=what != "box" or bare(c.content(list(at))) == bare(value),
                        capitals=bool(value) and shown.strip() != value and shown.strip() == value.upper())
            return spec, what
        raise Stuck(f"the box at {at} takes nothing that we tried")

    def failed(self):
        """A copy got stuck right after this try. The next copy leaves it out."""
        if self.last:
            at, whose, what = self.last
            self.known.pop(at, None)
            self.broke.setdefault(at, set()).add((whose, what))

    def finished(self):
        """The form saved right after this box, so the screen behind it is no window of the box. The box did its work."""
        if self.maybe:
            self.known[self.maybe[0]], self.maybe = self.maybe[1], None

    def gone(self, c):
        """Less than half of the words of the form are left, counted line by line: this is another screen. One long line of help that
        changes with every box is only one line."""
        lines = {}
        for i, b in enumerate(cells(c.form)):
            if b not in (0, 32) and i not in c.idle and not any(r * 80 + k <= i < r * 80 + k + n for r, k, n in self.seen):
                lines.setdefault(i // 80, []).append(cells(c.f)[i] == b)
        return sum(sum(x) / len(x) for x in lines.values()) * 2 < len(lines)

    def run(self, c, limit=170):
        """Fill the form in this copy. Known boxes get what worked before.

        Returns the events in their order and why it stopped. An event holds the keys that it needed and the words that were new on the screen.
        It stops at the first place that is no proven box of this form, and sends nothing there. A form that saves on Enter in its last
        box goes back to a screen that stood there the whole time, and only the changed file and the way to the form tell.
        """
        c.form = first = c.f
        self.seen, trail, end, saved, self.maybe, self.over = [], [], time.time() + limit, False, None, None

        def event(kind, before, keys, changes, **more):
            nonlocal saved
            saved |= bool(trail) and c.f["changes"] > changes
            trail.append(dict(kind=kind, keys=c.keys[keys:], words=words, saved=saved, **more))

        what, now = c.where(first, first, self.seen)
        before = first
        while time.time() < end:
            words, keys, changes = c.new_words(before), len(c.keys), c.f["changes"]
            if what in ("box", "other", "window") and self.gone(c):
                self.over = words
                if saved or c.changed():
                    self.finished()
                    return trail, "a file changed"
                return trail, "the form went away"
            if what == "box" and now["here"]:
                at = tuple(now["here"])
                if saved or at in self.seen:
                    return trail, "a file changed" if saved else "back in a box we had"
                top = self.seen[0] if self.seen else at
                if at[1:] == top[1:] and at[0] == top[0] + 1 and len(self.seen) > 1 and all(b[0] == top[0] for b in self.seen):
                    return trail, "the next row of a list"  # each row of this form is a record of its own
                if any(b[0] == at[0] and b[1] < at[1] + at[2] and at[1] < b[1] + b[2] for b in self.seen):
                    # A box stands where another box stood, so the form went on to another page. One map is one page.
                    return trail, "the form goes on to another page, and only the first page is learned"
                c.begin(at)
                try:
                    c.prove(at)
                except Ended:
                    self.over = words
                    return trail, "a file changed" if c.wrote else "the form is over"
                except (Unproven, Danger) as e:
                    return trail, f"a place that is no proven box: {e}"
                self.seen.append(at)
                before = c.f
                if at in self.known:
                    k = self.known[at]
                    self.last = (at, k["whose"], k["value"] if k["whose"] == "ours" else k["how"])
                    if k["value"]:
                        c.type(list(at), k["value"], ours=k["whose"] in ("ours", "letter"))
                    if c.look()["here"] == list(at):
                        c.press("Enter", at=list(at))
                    what, now = c.where(before, c.form, self.seen)
                    if what == "box" and tuple(now["here"]) == at:
                        raise Stuck("a box refused a value that it took before")
                else:
                    k, what = self.one_box(c, at, now["label"], self.seen)
                    now = c.look(before=c.form)
                    if what != "window":
                        self.known[at] = k
                    else:
                        self.maybe = (at, k)
                if len(self.seen) == 1:
                    if moved(c.f, first, c.idle)[0] > 200:  # the whole form can come after the first box
                        c.form, c.opened = c.f, [*c.opened, c.f]
                trail.append(dict(kind="box", at=at, words=words))
            elif what == "question":
                q = now["asks"]
                if len([t for t in trail if t["kind"] == "question"]) > 6:
                    return trail, "too many questions"
                before, line = c.f, c.asked_words(q)
                letter = c.answer(q)
                event("question", before, keys, changes, asks=line, answer=letter)
                c.still(0.4)
                if len(self.seen) <= 1:  # the rest of the form comes after a first question
                    c.form, c.opened = c.f, [*c.opened, c.f]
                what, now = c.where(before, c.form, self.seen)
            elif what == "answers":
                before = c.f
                chosen = c.choose(now["asks"], now["answers"])
                c.still(0.4)
                event("answers", before, keys, changes, asks=chosen)
                # The word that saves was taken. Some programs write only when the form is left, so the files say nothing yet.
                return trail, "answered"
            elif what == "window":
                # A list or a message over the form. Enter takes its line. When that leads on, the box is done.
                # After a save the lit line in it can be one of a menu.
                if now["here"] and c.changed():
                    self.over = words
                    self.finished()
                    return trail, "a file changed"
                before = c.f
                try:
                    c.press("Enter", quiet=0.4)
                except Ended:
                    self.over = words
                    return trail, "the form is over"
                event("window", before, keys, changes)
                what, now = c.where(before, c.form, self.seen)
                at, k = self.maybe or (None, None)
                if at:
                    if what == "box" and tuple(now["here"]) != at:
                        self.known[at] = dict(k, window=True)
                    else:
                        self.broke.setdefault(at, set()).add((k["whose"], k["value"] if k["whose"] == "ours" else k["how"]))
                        if what == "box":
                            self.seen.remove(at)
                    self.maybe = None
                elif [t["kind"] for t in trail[-3:]] == ["window"] * 3:
                    return trail, "windows that do not go away"
            else:
                if c.changed():
                    self.over = words
                return trail, "a file changed" if saved or c.changed() else "nothing we know"
            self.last = None
        return trail, "time"
