"""The DH cash register, 2001: its stock file, file locking, and two computers on one folder. test_dhpos.py [out folder]"""
import os, shutil, sys, time

sys.path[:0] = ["/s/2a", "/t"]
import old, shops
from dhpos_layout import LAYOUT, read, records

BOOK = shops.PROGRAMS["dhpos"]["folder"]
OUT = sys.argv[1] if len(sys.argv) > 1 else None
ONLY = sys.argv[2:]
failed = []


def files(folder):
    return {n: open(f"{folder}/{n}", "rb").read() for n in sorted(os.listdir(folder)) if os.path.isfile(f"{folder}/{n}")}


def new_thing(p, number, name, price="4.50", sale="3.95", more=False):
    """Fill one empty line. Without `more` it stops after the sale price: Esc leaves the list, and what was typed is already in the file."""
    shops.open_form(p, "dhpos")
    for box, text in (("stock", number), ("description", name), ("tax", "0"), ("price", price), ("sale", sale)):
        shops.fill_cell(p, box, text)
    if more:
        shops.fill_cell(p, "category", "2")  # it takes the number of the line, and then shows the word
    shops.save(p, "dhpos")


def changed_records(a, b):
    return [(i, x, y) for i, (x, y) in enumerate(zip(records(a), records(b))) if x != y]


def test(run):
    if ONLY and run.__name__ not in ONLY:
        return
    ok, say = run()
    print("PASS" if ok else "FAIL", run.__name__ + ":", say, flush=True)
    failed.extend([] if ok else [run.__name__])


@test
def one_item_added_other_bytes_same():
    before = files(BOOK)
    p = shops.start("dhpos")
    new_thing(p, "900099", "SAMPLE NOTE BOARD")
    p.press("Esc", wait=0.5)
    p.stop()
    after = files(p.work)
    if OUT:
        shutil.copytree(p.work, f"{OUT}/dhpos-added", dirs_exist_ok=True)
    a, b = before["KEYSHOP.TBL"], after["KEYSHOP.TBL"]
    rows = changed_records(a, b)
    row = read(rows[0][2])
    named = {i for c in LAYOUT["columns"] for i in range(c["at"], c["at"] + c["len"])}
    bytes_changed = [i for i in range(120) if rows[0][1][i] != rows[0][2][i]]
    was_free = not rows[0][1][50:64].strip(b" \0")
    index = [(i, before["KEYSHOP.IDX"][i], after["KEYSHOP.IDX"][i]) for i in range(1000) if before["KEYSHOP.IDX"][i] != after["KEYSHOP.IDX"][i]]
    others = sorted(n for n in after if after[n] != before.get(n) and n not in ("KEYSHOP.TBL", "KEYSHOP.IDX"))
    want = {"STOCK": "900099", "DESC": "SAMPLE NOTE BOARD", "PRICE": "4.50", "SALE": "3.95", "TAX": "0", "ONHAND": "0.000", "SOLD": "0.000"}
    ok = len(a) == len(b) and len(rows) == 1 and was_free and set(bytes_changed) <= named and all(row[k] == v for k, v in want.items())
    ok &= len(index) == 1 and index[0][0] == rows[0][0] and index[0][2] == 900099 % 256 and a[:120] == b[:120]
    return ok, f"file still {len(b)} bytes, 1 line changed (number {rows[0][0]}, it was free), {len(bytes_changed)} bytes of it, all in named columns; index: {index}; other files changed by the program itself: {others}; row {row}"


@test
def a_thing_with_its_category():
    p = shops.start("dhpos")
    before = files(p.work)["KEYSHOP.TBL"]
    new_thing(p, "900098", "SAMPLE GIFT BAG", more=True)
    shops.maintenance(p, "2", "STOCK NUMBER")
    p.press("End", wait=0.6)
    shown = p.text()[p.cursor()[0]]
    p.stop()
    rows = changed_records(before, files(p.work)["KEYSHOP.TBL"])
    row = read(rows[0][2])
    return len(rows) == 1 and row["CATEGORY"] == "2" and "GIFTS" in shown, f"2 is GIFTS, the screen shows it: {'GIFTS' in shown}, the byte holds {row['CATEGORY']}"


@test
def the_thing_is_found_again():
    p = shops.start("dhpos")
    new_thing(p, "900097", "SAMPLE CARD BOX")
    shops.maintenance(p, "2", "STOCK NUMBER")
    p.press("End", wait=0.6)
    row = p.cursor()[0]
    line = p.text()[row]
    p.stop()
    ok = "900097" in line and "SAMPLE CARD BOX" in line and "4.50" in line
    return ok, f"End stands on row {row}: {line.strip()}"


@test
def letters_through_key_screen_and_file():
    """Every byte from 0x20 to 0xFE but 0x7F, 20 in each description, between two X."""
    codes = [b for b in range(0x20, 0xFF) if b != 0x7F]
    p, bad = shops.start("dhpos"), []
    for i in range(0, len(codes), 20):
        part = codes[i : i + 20]
        shops.open_form(p, "dhpos")
        shops.fill_cell(p, "stock", str(900200 + i))
        p.type("X" + "".join(p.letters[b] for b in part) + "X", wait=0.2)
        shown = p.frame()["cells"][4 * 80 + 15 : 4 * 80 + 39].rstrip(b" ")
        p.press("Enter", wait=0.2)
        shops.save(p, "dhpos")
        kept = next(r[:24].rstrip(b" ") for r in records(files(p.work)["KEYSHOP.TBL"]) if r[50:64].strip() == str(900200 + i).encode())
        want = b"X" + bytes(part) + b"X"
        if shown != want or kept != want:
            bad += [hex(b) for b in part if b not in shown or b not in kept] or [f"{shown!r} {kept!r}"]
    p.stop()
    return not bad, f"{len(codes)} bytes typed, not the same on the screen or in the file: {bad or 'none'}"


@test
def file_locking_on_and_off():
    notes, ok = [], True
    for lock in ("off", "on"):
        p = shops.start("dhpos", file_locking=lock)
        new_thing(p, "900096", "SAMPLE LOCK")
        p.stop()
        found = any(read(r)["STOCK"] == "900096" for r in records(files(p.work)["KEYSHOP.TBL"]))
        ok &= found
        notes.append(f"{lock}: {'saved' if found else 'NOT saved'}")
    return ok, "; ".join(notes)


class Machine:
    """One of two emulators. The driver talks to one port at a time, so pick it before each step."""

    def __init__(self, port, lock, **more):
        old.PORT = self.port = port
        spec = shops.PROGRAMS["dhpos"]
        self.p = old.Old(BOOK, spec["start"], 437, {"keyboard_layout": "us", "file_locking": lock, "webserver_port": str(port)}, log=f"/tmp/{port}.log", **more)

    def __enter__(self):
        old.PORT = self.port
        return self.p

    def __exit__(self, *_):
        return False


@test
def two_computers_on_one_folder():
    notes, ok = [], True
    for lock in ("off", "on"):
        one = Machine(8086, lock)
        two = Machine(8087, lock, keep=True)
        with one as p:
            shops.main_menu(p)
        with two as p:
            shops.main_menu(p)
        with one as p:
            shops.open_form(p, "dhpos")
            shops.fill_cell(p, "stock", "900091")
            shops.fill_cell(p, "description", "SAMPLE FROM ONE")
        with two as p:  # while the first still stands on its half-filled line
            shops.open_form(p, "dhpos")
            shops.fill_cell(p, "stock", "900092")
            shops.fill_cell(p, "description", "SAMPLE FROM TWO")
            shops.fill_cell(p, "tax", "0")
            shops.fill_cell(p, "price", "2.00")
            shops.save(p, "dhpos")
        with one as p:
            shops.fill_cell(p, "tax", "0")
            shops.fill_cell(p, "price", "1.00")
            shops.save(p, "dhpos")
        both = [read(r) for r in records(files(one.p.work)["KEYSHOP.TBL"])]
        one.p.stop()
        two.p.stop()
        a = [r for r in both if r["STOCK"] == "900091"]
        b = [r for r in both if r["STOCK"] == "900092"]
        good = len(a) == len(b) == 1 and a[0]["PRICE"] == "1.00" and b[0]["PRICE"] == "2.00" and a[0]["DESC"].endswith("ONE") and b[0]["DESC"].endswith("TWO")
        ok &= good
        notes.append(f"locking {lock}: {'both things are whole' if good else f'BROKEN {a} {b}'}")
    return ok, "; ".join(notes)


print("failed:", failed or "none")
