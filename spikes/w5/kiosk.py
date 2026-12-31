"""Kiosk, German, version 1.2C, rebuilt by its maker in 2026 from his source of 1993. Runs in the emulator container.

kiosk.py book <folder with KIOSK.EXE and KIOSK.REZ> <out>   an empty start, then 22 invented customers
kiosk.py five <that book> <out>                             the five records of docs/spikes/w5.md

The program itself is not in this repo: its licence does not cover all parts of it. See docs/spikes/w5.md.
Our common typist cannot fill this form: it goes to the next box with Enter, and here Enter saves. Tab goes on.
"""
import hashlib, json, os, shutil, sys, time

sys.path[:0] = ["/s/2a", "/t"]
from five import book_sha, runs
from old import Old

FIXED = ("KIOSK.EXE", "KIOSK.REZ")
BOXES = {"name": (6, 9, 35), "first": (6, 49, 20), "street": (9, 9, 60), "town": (10, 9, 60), "phone": (12, 9, 30)}
AT = {"name": (4, 36), "first": (40, 21), "street": (61, 61), "town": (122, 61), "phone": (183, 31)}
SIZE = 254
TREES = "Ahorn Birke Buche Eiche Erle Esche Fichte Hasel Kastanie Kiefer Kirsche Linde Pappel Pflaume Quitte Robinie Tanne Ulme Weide Wacholder Walnuss Zeder".split()
FIVE = [
    ("Sample-Müller", "Jörg", "Königstraße 12", "D-80331 München", "089 / 555 01 01"),
    ("Sample-Weiß", "Änne", "Größenweg 3 a", "Gößweinstein", "0 92 42 / 55 01"),
    ("Sample Süßwarenhändler Böhm Gärtner", "Übersee-Ölaf Ärztin", "Straße der überaus größten Äpfel, Öfen und Übungen, Haus 1-9", "Öhringen", "07941 555-0100 oder 0104 abend"),
    ("SAMPLE ÄÖÜ", "ß", "Ä", "Ö", "Ü"),
    ("Sample/Käse & Brötchen (GmbH)", "", "Platz 5", "Übach", "5550105"),
]
FIRST = ["Lieferantenstamm existiert", "Kundenstamm existiert", "Artikelstamm existiert", "Ordersatz-Aktivliste", "Liste aktueller Bestell", "Druckeroptionen"]


def start(folder):
    p = Old(folder, ["KIOSK.EXE"], 437, {"keyboard_layout": "us"})
    for words in ([] if os.path.exists(f"{folder}/KUNDEN.DAT") else FIRST) + ["Kioskverwaltung"]:
        assert p.wait_for(words, 20), words
        p.press("Enter", wait=0.5)
    assert p.wait_for("Aktuelle Bestellungen \u2550", 5), "no first window"
    p.press("Esc", wait=0.6)
    return p


def customers(p):
    p.press("F10", wait=0.5)
    p.press("Right", "Right", "Right", "Enter", wait=0.5)
    assert p.wait_for("Kundenstamm...", 3), "no menu"
    p.type("k", wait=0.4)
    assert p.wait_for("Kundenstamm \u2550", 3), "no list"


def add(p, who):
    """Type one customer and look at every box before the save. The list must be open."""
    p.press("Insert", wait=0.4)
    assert p.wait_for("Kundensatz", 3), "no form"
    for box, value in zip(BOXES, who):
        assert p.cursor_in(BOXES[box]), f"not in {box}"
        p.type(value, wait=0.15)
        assert p.box(BOXES[box]) == value, (box, p.box(BOXES[box]), value)
        p.press("Tab", wait=0.15)
    p.press("Enter", wait=0.6)
    assert not any("Kundensatz" in line for line in p.text()), "the form did not close"


def end(p):
    """The list of names is written only when the program ends."""
    p.press("Esc", wait=0.4)
    p.press("AltX", wait=0.5)
    assert p.wait_for("C:\\>", 10), "did not end"


def files(folder):
    return {n: open(f"{folder}/{n}", "rb").read() for n in sorted(os.listdir(folder)) if n not in FIXED}


def records(raw):
    assert len(raw) % SIZE == 0
    return [raw[i : i + SIZE] for i in range(SIZE, len(raw), SIZE)]


def make(original, out):
    p = start(original)
    customers(p)
    for i, tree in enumerate(TREES):
        add(p, (f"Sample {tree}", "", f"Beispielweg {i + 1}", "Musterstadt", f"555 01{i:02d}"))
    end(p)
    shutil.copytree(p.work, out)
    p.stop()
    print(len(records(files(out)["KUNDEN.DAT"])), "customers", {n: len(x) for n, x in files(out).items()})


def one(book, who, out):
    before = files(book)
    p = start(book)
    began = time.time()
    customers(p)
    add(p, who)
    end(p)
    after = files(p.work)
    ms = int((time.time() - began) * 1000)
    fixed = all(open(f"{book}/{n}", "rb").read() == open(f"{p.work}/{n}", "rb").read() for n in FIXED)
    again_folder = f"/tmp/again-{time.time_ns()}"
    shutil.copytree(p.work, again_folder)
    p.stop()

    # A new start of the program on the saved files, then the record through its own list.
    p = start(again_folder)
    customers(p)
    for _ in range(len(TREES) + 2):
        lines = p.text()
        row = p.cursor()[0]
        if lines[row][5:].startswith((who[0] + (f", {who[1]}" if who[1] else ""))[:25]):
            break
        p.press("Down", wait=0.15)
    p.press("Enter", wait=0.5)
    assert p.wait_for("Kundensatz", 3), "the record did not open"
    again = {box: p.box(at) for box, at in BOXES.items()}
    p.press("Esc", wait=0.4)
    p.stop()

    old, new = records(before["KUNDEN.DAT"]), records(after["KUNDEN.DAT"])
    values = dict(zip(BOXES, who))
    held = {box: new[-1][at + 1 : at + 1 + new[-1][at]] for box, (at, _) in AT.items()}
    problems = [w for w, bad in {
        f"reopened differs {again}": again != values, "an old row changed": new[:-1] != old, "not one new row": len(new) != len(old) + 1, "file differs": held != {k: v.encode("cp437") for k, v in values.items()},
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
            problems, ms = one(given, who, f"{out}/kiosk-{n}.json")
        except AssertionError as e:
            problems, ms = [str(e)], 0
        good += not problems
        print("PASS" if not problems else "FAIL", f"kiosk record {n}, {ms / 1000:.1f} s", *problems, flush=True)
    print(f"{good} of {len(FIVE)} typed, seen, stored and reopened. The checker comes next")
    sys.exit(good != len(FIVE))
