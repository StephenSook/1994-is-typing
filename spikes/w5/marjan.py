"""Marjan 3.50, Dutch, 1992, unchanged. A catalogue of programs on diskettes. Runs in the emulator container.

marjan.py book <folder of the program> <out>   its own empty book, then 22 invented programs
marjan.py five <that book> <out>               the five records of docs/spikes/w5.md

A script of its own, because a saved record opens in the row where the list shows it. Our map knows only fixed places.
"""
import json, os, shutil, sys, time

sys.path[:0] = ["/s/2a", "/t"]
import dbf
from five import book_sha, runs
from old import Old

FIXED = ("MARJAN.EXE", "MARJAN.CFG", "HELPTEXT.DBF", "HELPTEXT.DBT", "HELPIDX.NTX")
BOXES = {"name": (3, 30, "NAME"), "disk": (36, 5, "DISKNR"), "disks": (48, 2, "DISKS"), "archive": (56, 2, "ARCNR"), "category": (62, 2, "CATNR")}
NEW_ROW = 17
TREES = "Beuk Berk Eik Els Es Esdoorn Hazelaar Hulst Iep Kastanje Kers Linde Meidoorn Mispel Olm Plataan Populier Spar Vlier Walnoot Wilg Zilverspar".split()
FIVE = [
    ("Sample Financiën één", "S0101", "1", "1", "1"),
    ("Sample Coördinatie privé", "S0102", "2", "2", "3"),
    ("Sample Reünie crèche & enquête", "S0103", "10", "1", "2"),
    ("Sample Geïnd à ƒ 5", "S0104", "99", "3", "10"),
    ("SAMPLE ÉÉN Ä Ö Ü É", "s-105", "1", "4", "4"),
]


def start(folder):
    p = Old(folder, ["MARJAN.EXE"], 437, {"keyboard_layout": "us"})
    assert p.wait_for("Registratie", 20), "no first page"
    time.sleep(0.5)
    p.press("Right", wait=0.3)
    p.press("Enter", wait=0.6)
    assert p.wait_for("PROGRAMMA", 5), "no list"
    return p


def editing(p):
    return "F3 Tabel" in " ".join(p.text()[24].split())


def until(test, limit=5.0):
    end = time.time() + limit
    while time.time() < end:
        if test():
            return True
        time.sleep(0.05)
    return False


def add(p, who):
    """The new line is always row 17. A full box moves on by itself."""
    if not editing(p):  # an empty book opens the new line by itself
        p.press("Insert", wait=0.3)
    assert until(lambda: editing(p)), "no new line"
    for box, value in zip(BOXES, who):
        col, size, _ = BOXES[box]
        at = (NEW_ROW, col, size)
        assert until(lambda: p.cursor()[0] == NEW_ROW and p.cursor()[1] == col), f"not at the start of {box}, {p.cursor()}"
        p.type(value, wait=0.15)
        if box == "disk":  # a list of diskette kinds comes over it
            if not p.wait_for("Kies het type disk", 0.4):
                p.press("Enter", wait=0.2)
            assert p.wait_for("Kies het type disk", 3), "no list of diskettes"
            p.press("Enter", wait=0.3)
        if box != "category":  # the last box closes the line, which then stands in its own row
            assert until(lambda: p.box(at) == value, 1), (box, p.box(at), value)
        if editing(p) and p.cursor_in(at, 0.12):
            p.press("Enter", wait=0.2)
    assert until(lambda: not editing(p)), "the line did not close"
    time.sleep(0.3)


def end(p):
    p.press("Esc", wait=0.5)
    p.press("Esc", wait=0.4)
    assert p.wait_for("Zeker weten", 3), "no question at the end"
    p.type("J", wait=0.3)
    if any("Zeker weten" in line for line in p.text()):
        p.press("Enter", wait=0.3)
    assert p.wait_for("Bedankt", 8), "did not end"


def reopen(p, who):
    """Find it with the program's own search, open the line, read every box in it."""
    p.press("F4", wait=0.4)
    assert p.wait_for("File - Zoek", 3), "no search"
    p.type(who[0], wait=0.2)
    p.press("Enter", wait=0.6)
    row = p.cursor()[0]
    p.press("Enter", wait=0.4)
    assert until(lambda: editing(p)), "the line did not open"
    row = p.cursor()[0]
    again = {box: p.box((row, col, size)).strip() for box, (col, size, _) in BOXES.items()}
    p.press("Esc", wait=0.4)
    return again


def files(folder):
    return {n: open(f"{folder}/{n}", "rb").read() for n in sorted(os.listdir(folder)) if n not in FIXED}


def make(original, out):
    p = start(original)
    for i, tree in enumerate(TREES):
        add(p, (f"Sample {tree}", f"D{i + 1:04d}", str(1 + i % 3), str(i % 12), str(i)))
    end(p)
    shutil.copytree(p.work, out)
    p.stop()
    print(len(dbf.rows(files(out)["PROGRAMS.DBF"])), "programs", {n: len(x) for n, x in files(out).items()})


def one(book, who, out):
    before = files(book)
    p = start(book)
    began = time.time()
    add(p, who)
    end(p)
    ms = int((time.time() - began) * 1000)
    after = files(p.work)
    fixed = all(open(f"{book}/{n}", "rb").read() == open(f"{p.work}/{n}", "rb").read() for n in FIXED)
    again_folder = f"/tmp/again-{time.time_ns()}"
    shutil.copytree(p.work, again_folder)
    p.stop()
    p = start(again_folder)
    again = reopen(p, who)
    p.stop()

    old, new = dbf.rows(before["PROGRAMS.DBF"]), dbf.rows(after["PROGRAMS.DBF"])
    values = dict(zip(BOXES, who))
    held = {box: new[-1][1][column].strip(b" ") for box, (_, _, column) in BOXES.items()}
    problems = [w for w, bad in {
        f"reopened differs {again}": again != values, "an old row changed": new[:-1] != old, "not one new row": len(new) != len(old) + 1, f"file differs {held}": held != {k: v.encode("cp437") for k, v in values.items()},
        "new files": set(before) != set(after), "the program itself changed": not fixed,
    }.items() if bad]
    save = {"run": {"values": values, "again": again, "ms": ms}, "rows": len(old), "key": who[0], "parent": book_sha(before), "sha": book_sha(after), "fields": {k: v.hex() for k, v in held.items()},
            "changes": {n: runs(before[n], after[n]) for n in before if before[n] != after[n]}}
    with open(out, "w", encoding="utf8") as f:
        json.dump(save, f, ensure_ascii=False, indent=2)
        f.write("\n")
    return problems, ms


if __name__ == "__main__":
    what, given, out = sys.argv[1:4]
    if what == "book":
        make(given, out)
        sys.exit()
    good = 0
    for n, who in enumerate(FIVE, 1):
        try:
            problems, ms = one(given, who, f"{out}/marjan-{n}.json")
        except AssertionError as e:
            problems, ms = [str(e)], 0
        good += not problems
        print("PASS" if not problems else "FAIL", f"marjan record {n}, {ms / 1000:.1f} s", *problems, flush=True)
    print(f"{good} of {len(FIVE)} typed, seen, stored and reopened. The checker comes next")
    sys.exit(good != len(FIVE))
