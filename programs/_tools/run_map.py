"""Follow a map word for word on the real program. run_map.py <id> <book folder> <out folder> [measure]
With "repo" for the book folder it starts from the program and the clean book of this repo.

This knows nothing about any program: all it has is manifest.json, form.json and map.json. If it can add a record, see
it again on the screen and find it in the file, the map is right. It writes the book after the save to <out folder>.
`measure` prints the title's column and the screen print instead of refusing a wrong one. Runs in the container.
"""
import hashlib, json, os, re, shutil, sys, time

sys.path[:0] = ["/s/2a", os.path.dirname(os.path.abspath(__file__))]
from old import Old, WrongMode

PICTURES = " \u263a\u263b\u2665\u2666\u2663\u2660\u2022\u25d8\u25cb\u25d9\u2642\u2640\u266a\u266b\u263c\u25ba\u25c4\u2195\u203c\u00b6\u00a7\u25ac\u21a8\u2191\u2193\u2192\u2190\u221f\u2194\u25b2\u25bc"
STILL = 0.12  # seconds without any change before a key may go in


class Stop(Exception):
    """The map and the program do not agree. Nothing more is typed."""


def screen_print(cells, letters, holes):
    """sha-256 over the picture of every cell, row by row, 4 bytes each, 0 for a cell in a box or in maskedCells."""
    covered = {r * 80 + c + i for r, c, n in holes for i in range(n)}
    pictures = [0 if i in covered else ord(PICTURES[b] if b < 32 else "\u2302" if b == 127 else letters[b]) for i, b in enumerate(cells)]
    return hashlib.sha256(b"".join(p.to_bytes(4, "little") for p in pictures)).hexdigest()


def printed(mask, value):
    """What a box shows when `value` fills its mask."""
    left = iter(value)
    return "".join(next(left, " ") if m in "9AX" else m for m in mask)


def without_groups(number, shown):
    """1.234,56 is 1234,56. Marks in any other place stay, so a shifted number still differs."""
    group = "." if number["decimal"] == "," else ","
    whole = shown.split(number["decimal"])[0].removeprefix("-").split(group)
    right = len(whole) > 1 and 1 <= len(whole[0]) <= 3 and all(len(part) == 3 for part in whole[1:])
    return shown.replace(group, "") if right else shown


def without_mask(mask, shown):
    return "".join(c for m, c in zip(mask, shown.ljust(len(mask))) if m in "9AX").strip()


def check_line(step, lines):
    if "line" in step:
        line = step["line"]
        row, col = line["row"], line["col"]
        body = lines[row][col:col + line["width"]] if row < len(lines) else ""
        if body.startswith(" ") or " ".join(body.split()) != line["text"]:
            raise Stop("the question has changed")


class Typist:
    def __init__(self, folder, book, helper=None, on=lambda *_: None, work="/tmp/c", keep=False, tables=None):
        self.manifest, self.form, self.map = (json.load(open(f"{folder}/{n}.json", encoding="utf8")) for n in ("manifest", "form", "map"))
        start = self.manifest["start"]
        conf = {**start["conf"], "machine": start["machine"], "keyboard_layout": start["keyboard"], "country": str(start["dosCountry"])}
        number = int(self.map["text"]["screen"]["table"][2:])
        self.on, self.answered, self.gap = on, [], 0.0  # gap: seconds between two letters
        self.values = {}
        self.p = Old(book, start["command"].split(";"), number, conf, helper=helper, work=work, keep=keep)

    def still(self, limit=6.0):
        """The screen and the cursor, once nothing moved for a moment."""
        end, since, last = time.time() + limit, time.time(), None
        while time.time() < end:
            try:
                f = self.p.frame()
            except WrongMode:  # a picture before the first menu
                end, last = end + 0.05, None
                time.sleep(0.05)
                continue
            now = (f["cells"], f["colours"], f["cursor"])
            if now != last:
                last, since = now, time.time()
                self.on("screen", f)
            elif time.time() - since > STILL:
                return f
            time.sleep(0.01)
        raise Stop("the screen did not stand still")

    def snapshot(self):
        """Read the cursor and all boxes from the same quiet picture."""
        f = self.still()
        text = "".join(self.p.letters[b] if b >= 32 else " " for b in f["cells"])
        return f, [text[i:i + 80] for i in range(0, len(text), 80)]

    def lines(self):
        return self.p.text()

    def shows(self, words, limit=12.0):
        if not self.p.wait_for(words, limit):
            raise Stop(f"waited for {words!r}: " + " / ".join(x.strip() for x in self.lines() if x.strip())[:600])

    def press(self, press):
        if any(c in press.get("text", "") for c in "{}"):
            raise Stop("unresolved text in a map step")
        self.on("key", press)
        if "key" in press:
            self.p.press(press["key"], wait=0.05)
        else:
            self.p.type(press["text"])
        return self.still()

    def steps(self, steps, between=None, named=None):
        lookup = None
        for i, step in enumerate(steps):
            previous, lookup = lookup, None
            if previous and step["press"].get("key") == "Enter":
                box, value = previous
                frame, lines = self.snapshot()
                r, c, n = box["at"]
                row, col = frame["cursor"]
                if row != r or not c <= col <= c + n:
                    continue
                if self.question(lines) or self.read_box(box, lines) != value:
                    raise Stop("the lookup box does not show its value")
                check_line(step, lines)
                if "waitFor" in step and not any(step["waitFor"] in line for line in lines):
                    raise Stop("the words for the lookup are missing")
                self.press(step["press"])
                continue
            self.ask_nothing()
            if between:
                between()
            if "waitFor" in step:
                self.shows(step["waitFor"])
            frame, lines = self.snapshot()
            check_line(step, lines)
            if named and i in named:
                b, value = named[i]
                box = self.lookup_box(b, frame)
                if self.read_box(box, lines) or self.question(lines) or any("?" in line for line in lines):
                    raise Stop("the lookup box is not clear")
                self.p.type(value)
                lookup = box, value
            else:
                self.press(step["press"])

    def lookup_box(self, b, frame):
        row, col = frame["cursor"]
        here = self.cursor_box((row, col))
        if here is b and col == b["at"][1]:
            return b
        # A separate search screen can put the same box elsewhere. As in find_boxes.py,
        # require the cursor at the start of a distinct run of the box's width.
        colours = frame.get("colours", b"")[row * 80:row * 80 + 80]
        width = b["at"][2]
        end = col + width
        if (here is None and end <= len(colours) and width < 80 and len(set(colours[col:end])) == 1
                and (not col or colours[col-1] != colours[col]) and (end == 80 or colours[end] != colours[col])):
            return {**b, "at": [row, col, width]}
        raise Stop("the cursor is not in the lookup box")

    def question(self, lines):
        ends = {e.get("waitFor") for e in self.map["endKeys"]}
        questions = [q for q in self.map["afterSaveAnswers"]
                     if q["whenShown"] not in ends and any(q["whenShown"] in line for line in lines)]
        if len(questions) > 1:
            raise Stop("two questions are showing")
        return questions[0] if questions else None

    def ask_nothing(self):
        """Answer a question of the program, if one of the known ones is on the screen."""
        _, lines = self.snapshot()
        q = self.question(lines)
        if not q:
            return False
        check_line(q, lines)
        if self.saves_on_last() and q["whenShown"] in self.answered:
            raise Stop("the question was already answered")
        for press in q["press"]:
            self.press(press)
        self.answered.append(q["whenShown"])
        self.p.wait_for("\0", 0.2)
        return True

    def cursor_box(self, cursor=None):
        row, col = cursor if cursor is not None else self.still()["cursor"]
        for b in self.map["boxes"]:
            r, c, n = b["at"]
            if row == r and c <= col <= c + n:
                return b
        return next(({"pass": m} for m in self.map["maskedCells"] if row == m[0] and m[1] <= col < m[1] + m[2]), None)

    def open_form(self, measure=False):
        self.steps(self.map["startKeys"])
        self.steps(self.map["pathKeys"])
        while self.ask_nothing():
            pass
        self.check_form(measure)

    def check_form(self, measure=False):
        t = self.map["expectTitle"]
        for _ in range(50):
            if self.cursor_box() is not None and t["text"] in self.lines()[t["row"]]:
                break
            time.sleep(0.05)
        f, line = self.still(), self.lines()[t["row"]].ljust(80)
        seen = screen_print(f["cells"], self.p.letters, [b["at"] for b in self.map["boxes"]] + self.map["maskedCells"])
        if measure:
            print(f"title column {line.find(t['text'])}, screen print {seen}")
        elif line[t["col"] :][: len(t["text"])] != t["text"] or seen != self.map["screenPrint"]:
            raise Stop(f"this is not the form the map knows: title {line.strip()!r}, print {seen}")

    def fill(self, values):
        """Type each value into its own box, in the order of the map."""
        self.values = dict(values)
        for b in self.map["boxes"]:
            value = self.values.get(b["key"], "")
            if b.get("required") and not value:
                raise Stop("a required box is empty")
            room = sum(c in "9AX" for c in b["mask"]) if b.get("mask") else b["at"][2]
            if len(value) > min(room, b.get("maxBytes", room)):
                raise Stop("a value is longer than its box")
        todo = [b["key"] for b in self.map["boxes"]]
        for _ in range(3 * len(todo) + 9):
            if not todo:
                return
            if self.ask_nothing():
                continue
            b = self.cursor_box()
            if b is None:
                time.sleep(0.05)
                continue
            if "pass" in b:
                self.press({"key": "Enter"})
                continue
            if b["key"] != todo[0]:
                raise Stop(f"the cursor is in {b['key']}, next is {todo[0]}")
            self.fill_box(b, values.get(b["key"], ""))
            todo.pop(0)
        raise Stop(f"boxes left: {todo}, cursor {self.p.cursor()}")

    def saves_on_last(self):
        # A single Esc back at the menu is the learner's ending. Esc on the form itself still saves.
        end = self.map["endKeys"]
        return (len(end) == 1 and end[0]["press"] == {"key": "Esc"} and "line" not in end[0]
                and end[0].get("waitFor") != self.map["expectTitle"]["text"])

    def check_last(self, b, value, frame, lines):
        title = self.map["expectTitle"]
        if self.question(lines) or any("?" in line for line in lines):
            raise Stop("a question is over the last box")
        if not lines[title["row"]].startswith(title["text"], title["col"]) or self.cursor_box(frame["cursor"]) is not b:
            raise Stop("the cursor left the last box")
        for earlier in self.map["boxes"][:-1]:
            if self.read_box(earlier, lines) != self.values.get(earlier["key"], ""):
                raise Stop("an earlier box changed")
        if self.read_box(b, lines) != value:
            raise Stop("the last box does not show its value")

    def fill_box(self, b, value):
        self.on("box", b["key"], "started")
        last = b is self.map["boxes"][-1] and self.saves_on_last()
        if last:
            self.check_last(b, "", *self.snapshot())
        if value:
            self.on("typed", value)
            self.p.type(value, gap=self.gap)
        frame, lines = self.snapshot()
        if last and self.question(lines):
            return
        if self.cursor_box(frame["cursor"]) is b:
            if last:
                self.check_last(b, value, frame, lines)
            self.p.press("Enter", wait=0.05)
        self.still()
        if last:
            # The form may already be gone. Only the reopened record can prove the last value.
            return
        shown = self.read_box(b)
        if shown != value:
            self.on("box", b["key"], "failed")
            raise Stop(f"box {b['key']} shows {shown!r}, asked {value!r}")
        self.on("box", b["key"], "matched")

    def read_box(self, b, lines=None):
        r, c, n = b["at"]
        raw = (self.lines() if lines is None else lines)[r].ljust(80)[c : c + n]
        if b.get("mask"):
            return without_mask(b["mask"], raw)
        return without_groups(b["number"], raw.strip()) if b.get("number") else raw.strip()

    def save(self):
        automatic = self.saves_on_last()
        if not automatic:
            self.steps(self.map["endKeys"])
        for _ in range(4):
            if not self.ask_nothing():
                break
        if automatic:
            cue = self.map["endKeys"][0].get("waitFor")
            if cue:
                self.shows(cue)
            _, lines = self.snapshot()
            if self.question(lines) or any("?" in line for line in lines):
                raise Stop("a question is still open")
            if all(self.read_box(b, lines) == self.values.get(b["key"], "") for b in self.map["boxes"]):
                raise Stop("the filled form is still showing")
        self.steps(self.map["leaveKeys"])
        self.still()

    def lookup_values(self):
        boxes = {b["key"]: b for b in self.map["boxes"]}
        named = {}
        for i, step in enumerate(self.map["openRow"]["keys"]):
            text = step["press"].get("text", "")
            if "{" not in text and "}" not in text:
                continue
            # The rule of FieldKey in packages/contract, and at most 78 letters: a text there has 80, with the two braces. The learner's names for private texts, such as {show-1}, never fit it.
            match = re.fullmatch(r"\{([a-z][A-Za-z0-9_]{0,77})\}", text)
            if not match or match[1] not in boxes:
                raise Stop("unknown or private lookup text")
            value = self.values.get(match[1])
            if not value:
                raise Stop("the lookup needs a box with a value")
            named[i] = boxes[match[1]], value
        return named

    def open_row(self, key=None):
        named = self.lookup_values()
        boxes = {b["column"]: b for b in self.map["boxes"]}
        own = boxes.get(self.map["keyColumn"])
        done = []

        def type_key():
            if not named and self.map["openRow"]["by"] == "key" and not done and own and self.cursor_box() is own:
                self.p.type(key)
                if self.cursor_box() is own:
                    self.p.press("Enter", wait=0.05)
                done.append(1)

        self.steps(self.map["openRow"]["keys"], type_key, named)
        time.sleep(0.3)
        type_key()
        self.still()

    def read_all(self):
        return {b["key"]: self.read_box(b) for b in self.map["boxes"]}


def sample(program):
    """One more invented record, never in the book."""
    return {
        "sccv": {"code": "23", "name": "SAMPLE, MARIA MACIEIRA", "address": "RUA DO EXEMPLO, 7", "city": "CAMPINAS", "postcode": "13010000", "state": "SP", "phone": "00195550199",
                 "rg": "1112223990", "cic": "11122233399099", "birthday": "05/06/62", "group": "N"},
        "alankar": {"client": "MISC", "department": "", "name": "SAMPLE, MARIA MAPLE", "address": "7 Example Road", "address2": "Sample Nagar", "address3": "", "place": "ADYAR", "city": "CHENNAI",
                    "pincode": "600020", "phone": "044-5550199", "fax": "", "about": "FRIEND"},
        "camera3": {"name": "SAMPLE, MARIA MACIEIRA", "address": "RUA DO EXEMPLO, 7", "district": "CENTRO", "city": "CAMPINAS", "state": "SP", "postcode": "13010", "phone": "5550199",
                    "cpf": "11122239963", "id": "1099", "birthday": "05/06/62", "person1": "", "person2": "", "person3": "", "person4": ""},
        "dhpos": {"stock": "900099", "description": "SAMPLE NOTE BOARD", "tax": "0", "price": "4.50", "sale": "3.95"},
        "fluxo": {"number": "1001", "account": "SAMPLE POUPAN\u00c7A S\u00c3O JO\u00c3O", "agency": "101", "opening": "1234,56", "now": "987,65", "since": "05/06/2027"},
    }[program]


if __name__ == "__main__":
    name, book, out = sys.argv[1:4]
    values = sample(name)
    if name == "camera3":
        from people import check_digits

        values["cpf"] = values["cpf"][:9] + check_digits(values["cpf"][:9])
    if book == "repo":
        from shops import whole

        book = whole(name)
    t = Typist(f"/m/{name}", book)
    try:
        t.open_form(measure=sys.argv[4:] == ["measure"])
        t0 = time.time()
        t.fill(values)
        t.save()
        took = time.time() - t0
        t.open_row(values.get({b["column"]: b["key"] for b in t.map["boxes"]}.get(t.map["keyColumn"], ""), None))
        again = t.read_all()
    except Stop as e:
        t.p.show("where it stopped")
        t.p.stop()
        print(f"FAIL map_adds_one_record [{name}]: {e}")
        raise SystemExit(1)
    t.p.stop()
    changed = sorted(n for n in os.listdir(t.p.work) if not os.path.exists(f"{book}/{n}") or open(f"{book}/{n}", "rb").read() != open(f"{t.p.work}/{n}", "rb").read())
    listed = {s["file"] for s in t.map["sideChanges"]} | {t.map["file"]}
    wrong = {k: (values[k], again[k]) for k in values if values[k] != again[k]}
    ok = not wrong and set(changed) <= listed
    print(f"{'PASS' if ok else 'FAIL'} map_adds_one_record [{name}]: {len(values)} boxes in {took:.1f} s, reopened {'the same' if not wrong else wrong}, files changed {changed}, not in the map: {sorted(set(changed) - listed) or 'none'}, answered {t.answered}")
    shutil.copytree(t.p.work, out, dirs_exist_ok=True)
    json.dump({"values": values, "again": again, "ms": int(took * 1000)}, open(f"{out}.json", "w"), ensure_ascii=False, indent=1)
    sys.exit(not ok)
