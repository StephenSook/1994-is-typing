"""Follow a map word for word on the real program. run_map.py <id> <book folder> <out folder> [measure]
With "repo" for the book folder it starts from the program and the clean book of this repo.

This knows nothing about any program: all it has is manifest.json, form.json and map.json. If it can add a record, see
it again on the screen and find it in the file, the map is right. It writes the book after the save to <out folder>.
`measure` prints the title's column and the screen print instead of refusing a wrong one. Runs in the container.
"""
import hashlib, json, os, shutil, sys, time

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


class Typist:
    def __init__(self, folder, book, helper=None, on=lambda *_: None, work="/tmp/c", keep=False, tables=None):
        self.manifest, self.form, self.map = (json.load(open(f"{folder}/{n}.json", encoding="utf8")) for n in ("manifest", "form", "map"))
        start = self.manifest["start"]
        conf = {**start["conf"], "machine": start["machine"], "keyboard_layout": start["keyboard"], "country": str(start["dosCountry"])}
        number = int(self.map["text"]["screen"]["table"][2:])
        self.on, self.answered, self.gap = on, [], 0.0  # gap: seconds between two letters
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
        return f  # a clock may never stand still

    def lines(self):
        return self.p.text()

    def shows(self, words, limit=12.0):
        if not self.p.wait_for(words, limit):
            raise Stop(f"waited for {words!r}: " + " / ".join(x.strip() for x in self.lines() if x.strip())[:600])

    def press(self, press):
        self.on("key", press)
        if "key" in press:
            self.p.press(press["key"], wait=0.05)
        else:
            self.p.type(press["text"])
        return self.still()

    def steps(self, steps, between=None):
        for step in steps:
            self.ask_nothing()
            if between:
                between()
            if "waitFor" in step:
                self.shows(step["waitFor"])
            self.still()
            self.press(step["press"])

    def ask_nothing(self):
        """Answer a question of the program, if one of the known ones is on the screen."""
        self.still()
        lines = self.lines()
        for q in self.map["afterSaveAnswers"]:
            if any(q["whenShown"] in line for line in lines) and not any(e["waitFor"] in line for e in self.map["endKeys"] if "waitFor" in e and q["whenShown"] == e["waitFor"] for line in lines):
                for press in q["press"]:
                    self.press(press)
                self.answered.append(q["whenShown"])
                self.p.wait_for("\0", 0.2)
                return True
        return False

    def cursor_box(self):
        row, col = self.still()["cursor"]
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
            self.fill_box(b, values[b["key"]])
            todo.pop(0)
        raise Stop(f"boxes left: {todo}, cursor {self.p.cursor()}")

    def fill_box(self, b, value):
        self.on("box", b["key"], "started")
        r, c, n = b["at"]
        if value:
            self.on("typed", value)
            self.p.type(value, gap=self.gap)
        self.still()
        row, col = self.p.cursor()
        if row == r and c <= col <= c + n:  # a full box moves on by itself
            self.p.press("Enter", wait=0.05)
        self.still()
        shown = self.read_box(b)
        if shown != value:
            self.on("box", b["key"], "failed")
            raise Stop(f"box {b['key']} shows {shown!r}, asked {value!r}")
        self.on("box", b["key"], "matched")

    def read_box(self, b):
        r, c, n = b["at"]
        raw = self.lines()[r].ljust(80)[c : c + n]
        if b.get("mask"):
            return without_mask(b["mask"], raw)
        return without_groups(b["number"], raw.strip()) if b.get("number") else raw.strip()

    def save(self):
        self.steps(self.map["endKeys"])
        for _ in range(4):
            if not self.ask_nothing():
                break
        self.steps(self.map["leaveKeys"])
        self.still()

    def open_row(self, key=None):
        boxes = {b["column"]: b for b in self.map["boxes"]}
        own = boxes.get(self.map["keyColumn"])
        done = []

        def type_key():
            if self.map["openRow"]["by"] == "key" and not done and own and self.cursor_box() is own:
                self.p.type(key)
                self.p.press("Enter", wait=0.05)
                done.append(1)

        self.steps(self.map["openRow"]["keys"], type_key)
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
