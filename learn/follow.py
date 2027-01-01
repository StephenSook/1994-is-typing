"""Types one record with a map and nothing else. It decides nothing: when the screen is not what the map says, it stops and says so.

The same meaning of a map as `programs/_tools/run_map.py`. Every key still goes through the one gate.
"""
import re, time

from one import BOX, Asked, Copy, Danger, Gone, Stuck, moved, real_text


class Stop(Exception):
    """The map and the program do not agree."""


class Typist(Copy):
    def __init__(self, setup, out, map):
        super().__init__(setup, out)
        self.map, self.answered, self.asked_on, self.sent, self.at_box = map, [], [], {}, None
        self.before = []  # the screen in front of each key of the map: (which keys, the how manieth, the screen)

    def lines(self):
        return self.look()["lines"]

    def shows(self, words, limit=12.0):
        end = time.time() + limit
        while not any(words in line for line in self.lines()):
            if time.time() > end:
                raise Stop(f"waited for {words!r}")
            self.still(0.12)

    def do(self, press, given=False, also=()):
        if "key" in press:
            skip, self.moved_on = self.moved_on and press["key"] == "Enter", False  # the value filled its box, and the program went on by itself
            return None if skip else self.press(press["key"], quiet=0.12, given=given, also=also)
        text = press["text"]
        if len(text) == 1:  # a placeholder is longer, and `go` puts the real text in
            return self.command(text, quiet=0.12, given=given)
        self.go([f"={text}"])

    def ask_nothing(self):
        self.still(0.12)
        lines = self.lines()
        ends = [e.get("waitFor") for e in self.map["endKeys"]]
        for q in self.map["afterSaveAnswers"]:
            if q["whenShown"] not in ends and any(q["whenShown"] in line for line in lines):
                if sum(words == q["whenShown"] and f["print"] == self.f["print"] for words, f in self.asked_on) >= 3 or len(self.asked_on) >= 40:
                    raise Stop(f"the question {q['whenShown']!r} does not go away")
                self.asked_on.append((q["whenShown"], self.f))
                for press in q["press"]:
                    self.do(press, lambda press=press: self.still_told(press.get("text") or press["key"]))
                self.answered.append(q["whenShown"])
                self.still(0.2)
                return True
        return False

    def given(self, name, n, press):
        """Did a person give this key? The keys to the form, but for the one that the learner found on the screen. And the keys that save, when
        the ending is exactly what the person said. Not the same key at another step."""
        if name == "openRow":
            return n < self.s.given_row
        own = name == "pathKeys" and self.s.added and n == len(self.map["pathKeys"]) - 1
        said = [s["press"] for s in self.map["endKeys"]] == self.s.given_end
        return name in ("startKeys", "pathKeys") and not own or name == "endKeys" and said

    def play(self, name, between=None):
        self.step = dict(endKeys="the save", leaveKeys="the leaving after the save").get(name)
        for n, step in enumerate(self.map["openRow"]["keys"] if name == "openRow" else self.map[name]):
            self.ask_nothing()
            if name in ("startKeys", "pathKeys", "openRow"):
                text = step["press"].get("text")
                self.on_the_way(text and real_text(text, {**self.values, **self.s.texts}))
            if between:
                between()
            if "waitFor" in step:
                self.shows(step["waitFor"])
            self.still(0.12 if name == "endKeys" else self.s.quiet)
            self.before.append((name, n, self.f))
            self.do(step["press"], self.given(name, n, step["press"]), self.s.tries if name == "endKeys" else ())

    def cursor_box(self):
        """The box of the map under the cursor. A place that is left alone counts only when it is a box on this screen too: the map also
        keeps the places of a clock there."""
        here, (row, col) = self.look()["here"], self.f["cursor"]
        exact = next((b for b in self.map["boxes"] if b["at"] == here), None)
        if exact:
            return exact
        if here in self.map["maskedCells"]:
            return {"pass": here}
        for b in self.map["boxes"]:
            r, c, n = b["at"]
            if row == r and c <= col < c + n:  # one place behind it can be its neighbour
                return b
        return None

    def open_form(self, check=False):
        self.first_screen()
        self.play("startKeys")
        self.play("pathKeys")
        self.on_the_way()
        self.still(self.s.quiet)
        while self.ask_nothing():
            pass
        self.form, self.opened = self.f, [self.f]  # what is new after this is a question, not a hint
        if check:
            t, line = self.map["expectTitle"], None
            for _ in range(50):
                line = "".join(self.lines()[t["row"] : t["row"] + 1])  # a screen with fewer rows has no such line
                if self.cursor_box() is not None and line[t["col"] :].startswith(t["text"]):
                    break
                self.still(0.12)
            holes = [b["at"] for b in self.map["boxes"]] + self.map["maskedCells"]
            seen = self.brain("print", frame=self.f, table=self.s.table, holes=holes)
            if not line[t["col"] :].startswith(t["text"]) or seen != self.map["screenPrint"]:
                raise Stop("this is not the form that the map knows")

    def fill(self, values, loose=False):
        """Each value into its own box, in the order of the map. `loose` lets a box show something else: only for the learner's own tests."""
        todo, asked = list(self.map["boxes"]), False
        for _ in range(3 * len(todo) + 9):
            if not todo:
                return
            if self.ask_nothing():
                asked = True
                continue
            b = self.cursor_box()
            if b is None:
                self.still(0.12)
                continue
            if len(self.had) == 1 and len(self.opened) == 1 and (asked or moved(self.f, self.opened[0], self.idle)[0] > 200):
                self.form, self.opened = self.f, [*self.opened, self.f]  # the rest of the form came after its first box, as in the walk
            if "pass" in b:
                self.begin(b["pass"])
                self.press("Enter", quiet=0.12, at=b["pass"])
                continue
            if b["key"] != todo[0]["key"]:
                self.at_box = b["key"]  # the program did not let us go on
                raise Stop(f"the cursor is in {b['key']}, next is {todo[0]['key']}")
            self.at_box = b["key"]
            self.fill_box(b, values.get(b["key"], ""), loose, last=len(todo) == 1)
            self.at_box = None
            todo.pop(0)
        raise Stop(f"boxes left: {[b['key'] for b in todo]}")

    def fill_box(self, b, value, loose, last=False):
        r, c, n = b["at"]
        self.still(0.12)
        self.begin(b["at"])
        self.prove(b["at"])  # also when it stays empty: Enter alone can take a line of a menu
        read = lambda f: self.brain("read_box", frame=f, table=self.s.table, rule=b)
        before = None
        if value:
            f = self.f
            try:
                got = self.type(b["at"], value, ours=b["key"] not in self.s.secret, skip=loose, source=b["key"])
            finally:
                self.sent[b["key"]] = self.tried
            if got["typed"] == len(value) and not got["silent"]:
                # A full box moves on with its last letter, so nobody sees that letter in it. All the others were there.
                cut = 2 * (r * 80 + c), 2 * (r * 80 + c + n)
                if read(dict(f, cells=f["cells"][: cut[0]] + got["last"].hex() + f["cells"][cut[1] :])) == value[:-1].rstrip():
                    before = value
        self.still(0.12)
        if self.in_box(b["at"]):  # a full box moves on by itself
            before = read(self.f)
            if not loose and before != value:
                raise Stop(f"the box {b['key']} does not show what was typed")
            self.press("Enter", quiet=0.12, at=b["at"])
        self.still(0.12)
        if not loose and read(self.f) != value:
            # The last box can save and take the form away. Then what it showed right before that key counts, and the file decides.
            if not (last and self.changed() and before == value):
                raise Stop(f"the box {b['key']} does not show what was typed")

    def save(self, explore=False):
        """The keys of the ending. With `explore` the learner also answers what the map does not know yet, and hands it back."""
        self.play("endKeys")
        self.extra = []
        for _ in range(4):
            if self.ask_nothing():
                continue
            if not explore:
                break
            what, now = self.where(self.f, self.form, [])
            keys = len(self.keys)
            if what == "question":
                words = self.asked_words(now["asks"])
                self.answer(now["asks"])
            elif what == "answers":
                words = self.choose(now["asks"], now["answers"])
            else:
                break
            self.extra.append((what, words, self.keys[keys:]))
            self.still(0.4)
        self.play("leaveKeys")
        self.still(0.5)

    def stays(self, values):
        """What still stands there after the save. None: the form went away, and nothing new asks for anything. Nothing: it is the form
        itself. Else what comes after it, in words that we may repeat."""
        title = self.map.get("expectTitle")
        if not title:
            return None
        form = "".join(self.lines()[title["row"] : title["row"] + 1])[title["col"] :].startswith(title["text"])
        read = lambda b: self.brain("read_box", frame=self.f, table=self.s.table, rule=b)
        typed = all(read(b) == values.get(b["key"], "") for b in self.map["boxes"])
        here = self.look()["here"]
        # A window can have its cursor at the very place where the form has a box. So only the words around the boxes say which one it is.
        inside = {r * 80 + c + i for r, c, n in [b["at"] for b in self.map["boxes"]] + self.map["maskedCells"] for i in range(n)}
        same = form and moved(self.f, self.opened[-1], [*self.idle, *inside])[0] < 20
        asks = self.where(self.f, self.form, [])[0] in ("question", "answers")
        if asks:
            return "a question"
        if same or typed:
            return ""
        if not form and (not here or any(moved(self.f, w, self.idle)[0] < 20 for w in self.way)):
            return None  # the lit line of the menu that the form came from is a place too
        over = self.brain("title", frame=self.f, table=self.s.table, first=here or [*self.f["cursor"], 1], covered=[])
        if over and over["text"].split() == title["text"].split():
            return ""
        words = [" ".join(over["text"].split())] if over else []
        old = self.brain("old", folder=self.s.home, table=self.s.table, texts=words)
        return next((f"the window {w!r}" for w, o, c in zip(words, old, self.s.private.clean(words)) if not o and w == c and not self.has_typed(w)), "another window")


def type_record(setup, map, values, out, check=False, loose=False):
    """One record in one copy. Says where it stopped, when it did. What is saved is not its business."""
    try:
        with Typist(setup, out, map) as c:
            stop, open, stays = None, None, None
            c.extra = []
            try:
                c.open_form(check)
                c.fill(values, loose)
                c.save(explore=loose)
                stays = c.stays(values)
            except (Stop, Stuck, Danger) as e:
                c.note("stopped", why=str(e))
                stop, open = str(e), e.open if isinstance(e, Asked) else None
            kept = c.keep()
            shown = {at: raw.decode(setup.table, "replace") for at, raw in c.shown.items()}
            return dict(shown=shown, asked_on=c.asked_on, stays=stays, after=out / "after", stop=stop, open=open, extra=c.extra, changes=kept["changes"], keys=kept["keys"], answered=c.answered,
                        sent=c.sent, before=c.before, at_box=c.at_box if stop else None, run=dict(steps=c.run, last=c.f))
    except (Gone, RuntimeError) as e:
        return dict(shown={}, asked_on=[], stays=None, after=None, stop=f"the emulator: {e}", open=None, extra=[], changes=[], keys=0, answered=[], sent={}, before=[], at_box=None, run=None)


def asks_for(steps):
    """The boxes whose values a way to a record needs: ={last-name}."""
    named = [BOX.fullmatch(s["press"].get("text", "")) for s in steps]
    return [n[1] for n in named if n and not re.fullmatch(r"(start|menu|show)-\d+", n[1])]


def open_again(setup, map, values, out, form):
    """A new start of the old program on the files after the save, and the way to the record. Gives back the run, with every key and screen, and
    the files as they are then.

    `values`: the record that was saved, `form`: the empty form as the learner saw it open. The key goes only into its own box there."""
    boxes = {b["column"]: b for b in map["boxes"]}
    way = map["openRow"]
    own, done = boxes.get(way["column"] if way["by"] == "column" else map["keyColumn"]), []
    named = asks_for(map["openRow"]["keys"])
    try:
        with Typist(setup, out, map) as c:
            c.values, c.saves = {k: values.get(k, "") for k in named}, False

            def type_key():
                here = c.cursor_box()
                if not done and not named and own and here and here.get("key") == own["key"]:
                    c.opened, c.form = [form], form
                    c.type(own["at"], values[own["key"]], ours=own["key"] not in c.s.secret, source=own["key"])
                    shown = lambda b: c.brain("read_box", frame=c.f, table=c.s.table, rule=b)
                    if c.in_box(own["at"]) and any(shown(b) != values[b["key"]] for b in map["boxes"]):
                        c.press("Enter", quiet=0.12, at=own["at"])
                    c.opened, c.form = (), None  # from here on the keys of the map count again
                    done.append(1)

            try:
                c.first_screen()
                c.play("startKeys")
                c.play("openRow", type_key)
                c.still(c.s.quiet)
                type_key()
                c.still(c.s.quiet)
            except (Stop, Stuck, Danger) as e:
                return dict(run=None, stop=str(e))
            run = dict(steps=c.run, last=c.f)
            c.keep()
            return dict(run=run, files=out / "after", stop=None, typed=bool(done or named), before=c.before)
    except (Gone, RuntimeError) as e:
        return dict(run=None, stop=f"the emulator: {e}")
